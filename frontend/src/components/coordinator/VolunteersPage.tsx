"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge, SkillTag, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Chip, Select } from "@/components/ui/Fields";
import { PageHeader } from "@/components/ui/PageHeader";
import { useStaff } from "@/components/staff/StaffShell";
import { type CoordinatorWorkspace, type DirectoryVolunteer, approvedCount, skillMatch } from "@/lib/api/coordinator";
import { errorMessage } from "@/lib/api/http";
import { decideApplication } from "@/lib/api/projects";
import { cx } from "@/lib/format";
import type { ApplicationItem, ApplicationStatus } from "@/lib/staffTypes";
import { initialsOf } from "@/lib/useSessionGuard";

const PAGE_SIZE = 10;

type Sort = "match" | "name" | "experience";

interface PoolVolunteer {
  id: number;
  name: string;
  /** Only known for volunteers who applied to one of your projects */
  email: string | null;
  location: string;
  skills: string[];
  years: number | null;
  applications: ApplicationItem[];
}

const STATUS: Record<ApplicationStatus | "none", { tone: Tone; label: string }> = {
  pending: { tone: "warning", label: "Pending" },
  approved: { tone: "success", label: "Approved" },
  rejected: { tone: "danger", label: "Rejected" },
  withdrawn: { tone: "neutral", label: "Withdrawn" },
  none: { tone: "neutral", label: "Not applied" },
};

const toggled = (list: string[], item: string) => (list.includes(item) ? list.filter((x) => x !== item) : [...list, item]);

/** Wireframe 23a-2 · Search every volunteer on Tandem: approve people who applied, invite the others (coming soon). */
export function VolunteersPage({
  data,
  directory,
  initialProjectId,
}: {
  data: CoordinatorWorkspace;
  directory: DirectoryVolunteer[];
  initialProjectId: string | null;
}) {
  const { notify } = useStaff();
  const assignable = data.projects.filter((p) => p.status === "active");
  const [selected, setSelected] = useState<number[]>([]);
  const [applications, setApplications] = useState(data.applications);
  // Next keeps visited pages alive and reloads their data on return, so take in the fresh list
  const [loaded, setLoaded] = useState(data.applications);
  if (loaded !== data.applications) {
    setLoaded(data.applications);
    setApplications(data.applications);
    setSelected([]);
  }
  const [projectId, setProjectId] = useState(
    assignable.some((p) => p.id === initialProjectId) ? initialProjectId! : (assignable[0]?.id ?? ""),
  );
  const [query, setQuery] = useState("");
  const [skills, setSkills] = useState<string[]>([]);
  const [experience, setExperience] = useState("0");
  const [statusFilter, setStatusFilter] = useState("");
  const [sort, setSort] = useState<Sort>("match");
  const [page, setPage] = useState(0);
  const [busy, setBusy] = useState(false);
  const [approvingId, setApprovingId] = useState<number | null>(null);

  const project = assignable.find((p) => p.id === projectId) ?? null;
  const required = useMemo(
    () => data.projects.find((p) => p.id === projectId)?.requiredSkills ?? [],
    [data.projects, projectId],
  );

  // Everyone on Tandem, joined with their applications to your projects (which also give their email)
  const pool = useMemo(() => {
    const byId = new Map<number, PoolVolunteer>(
      directory.map((d) => [d.id, { ...d, email: null, applications: [] }]),
    );
    for (const a of applications) {
      const v = byId.get(a.volunteerId);
      if (v) {
        v.applications.push(a);
        v.email ??= a.email;
      } else {
        byId.set(a.volunteerId, {
          id: a.volunteerId,
          name: a.volunteer,
          email: a.email,
          location: "",
          skills: a.skills ?? [],
          years: a.yearsExperience,
          applications: [a],
        });
      }
    }
    return [...byId.values()];
  }, [directory, applications]);

  const allSkills = useMemo(() => [...new Set(pool.flatMap((v) => v.skills))].sort(), [pool]);
  const applicationFor = (v: PoolVolunteer) => v.applications.find((a) => a.projectId === projectId) ?? null;

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const list = pool.filter((v) => {
      const status = v.applications.find((a) => a.projectId === projectId)?.status ?? "none";
      if (q && ![v.name, v.email ?? "", v.location, ...v.skills].join(" ").toLowerCase().includes(q)) return false;
      if (skills.length && !skills.every((s) => v.skills.includes(s))) return false;
      if ((v.years ?? 0) < Number(experience)) return false;
      if (statusFilter && status !== statusFilter) return false;
      return true;
    });
    return list.sort((a, b) => {
      if (sort === "experience") return (b.years ?? -1) - (a.years ?? -1) || a.name.localeCompare(b.name);
      if (sort === "match") return skillMatch(b.skills, required) - skillMatch(a.skills, required) || a.name.localeCompare(b.name);
      return a.name.localeCompare(b.name);
    });
  }, [pool, query, skills, experience, statusFilter, sort, projectId, required]);

  const pages = Math.max(1, Math.ceil(filtered.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const rows = filtered.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const approved = project ? approvedCount(applications, project.id) : 0;
  const filtersOn = !!query || skills.length > 0 || experience !== "0" || !!statusFilter;

  const filter = <T,>(set: (value: T) => void) => (value: T) => {
    set(value);
    setPage(0);
  };

  const clearFilters = () => {
    setQuery("");
    setSkills([]);
    setExperience("0");
    setStatusFilter("");
    setPage(0);
  };

  const approveOne = async (a: ApplicationItem) => {
    setApprovingId(a.id);
    try {
      const r = await decideApplication(a.id, "approved");
      setApplications((list) =>
        list.map((x) => (x.id === a.id ? { ...x, status: r.status, decidedOn: r.decidedOn, decidedBy: "you" } : x)),
      );
      setSelected((list) => list.filter((x) => x !== a.id));
      notify(`${a.volunteer} approved. They can now register for sessions.`);
    } catch (e) {
      notify(errorMessage(e));
    } finally {
      setApprovingId(null);
    }
  };

  const approveSelected = async () => {
    setBusy(true);
    let done = 0;
    let failed = 0;
    let next = applications;
    for (const id of selected) {
      try {
        const r = await decideApplication(id, "approved");
        next = next.map((a) => (a.id === id ? { ...a, status: r.status, decidedOn: r.decidedOn, decidedBy: "you" } : a));
        done += 1;
      } catch {
        failed += 1;
      }
    }
    setApplications(next);
    setSelected([]);
    setBusy(false);
    notify(failed ? `${done} approved, ${failed} could not be approved.` : `${done} ${done === 1 ? "volunteer" : "volunteers"} approved.`);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Volunteers"
        subtitle="Find volunteers on Tandem. Approve people who applied, or invite others to your project."
        actions={
          <Button variant="primary" disabled={!selected.length} loading={busy} onClick={approveSelected}>
            Approve selected ({selected.length})
          </Button>
        }
      />

      <Card className="mb-4 flex flex-wrap items-center gap-3 p-4">
        <span className="text-xs text-muted">Assigning to</span>
        <Select
          label="Assigning to project"
          className="w-full sm:w-72"
          value={projectId}
          onChange={(v) => {
            setProjectId(v);
            setSelected([]);
            setPage(0);
          }}
          options={assignable.length ? assignable.map((p) => ({ value: p.id, label: p.title })) : [{ value: "", label: "No active projects" }]}
        />
        {project && (
          <>
            <Badge tone="brand">
              {approved} / {project.needed ?? "–"} filled
            </Badge>
            <span className="min-w-0 text-xs text-muted">
              {required.length ? `Requires: ${required.join(" · ")}` : "No required skills"}
            </span>
          </>
        )}
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[240px_1fr]">
        <Card className="space-y-4 p-4">
          <CardTitle>Filters</CardTitle>
          <div>
            <label htmlFor="volunteerSearch" className="mb-1.5 block text-xs font-medium">
              Search
            </label>
            <input
              id="volunteerSearch"
              type="search"
              value={query}
              onChange={(e) => filter(setQuery)(e.target.value)}
              placeholder="Name, skill or city..."
              className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none placeholder:text-faint hover:border-ink/30 focus:border-brand focus:ring-4 focus:ring-brand/10"
            />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium">Skills</p>
            {allSkills.length ? (
              <div className="flex flex-wrap gap-1.5">
                {allSkills.map((s) => (
                  <Chip key={s} label={s} active={skills.includes(s)} onToggle={() => filter(setSkills)(toggled(skills, s))} />
                ))}
              </div>
            ) : (
              <p className="text-xs text-faint">No skills listed yet</p>
            )}
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium">Experience</p>
            <Select
              label="Minimum experience"
              value={experience}
              onChange={filter(setExperience)}
              options={[
                { value: "0", label: "Any" },
                { value: "1", label: "At least 1 year" },
                { value: "2", label: "At least 2 years" },
                { value: "3", label: "At least 3 years" },
              ]}
            />
          </div>
          <div>
            <p className="mb-1.5 text-xs font-medium">Status for this project</p>
            <Select
              label="Status for this project"
              value={statusFilter}
              onChange={filter(setStatusFilter)}
              options={[
                { value: "", label: "Any" },
                { value: "pending", label: "Pending" },
                { value: "approved", label: "Approved" },
                { value: "rejected", label: "Rejected" },
                { value: "none", label: "Not applied" },
              ]}
            />
          </div>
          <Button variant="outline" className="w-full" disabled={!filtersOn} onClick={clearFilters}>
            Clear filters
          </Button>
        </Card>

        <div className="min-w-0">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <p className="text-sm text-ink-soft">
              Showing {filtered.length} {filtered.length === 1 ? "volunteer" : "volunteers"}
            </p>
            <Select
              label="Sort volunteers"
              className="w-full sm:w-52"
              value={sort}
              onChange={(v) => setSort(v as Sort)}
              options={[
                { value: "match", label: "Sort: Best skill match" },
                { value: "experience", label: "Sort: Most experience" },
                { value: "name", label: "Sort: Name" },
              ]}
            />
          </div>

          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  <th className="w-10 px-4 py-2.5">
                    <span className="sr-only">Select</span>
                  </th>
                  {["Volunteer", "Skills", "Experience", "Match", "Status"].map((c) => (
                    <th key={c} className="whitespace-nowrap px-4 py-2.5 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((v) => {
                  const application = applicationFor(v);
                  const status = STATUS[application?.status ?? "none"];
                  const canApprove = application?.status === "pending";
                  const checked = !!application && selected.includes(application.id);
                  return (
                    <tr key={v.id} className={cx("transition-colors hover:bg-brand-soft/40", checked && "bg-brand-soft/50")}>
                      <td className="px-4 py-2.5">
                        <input
                          type="checkbox"
                          aria-label={`Select ${v.name}`}
                          title={canApprove ? undefined : "Only pending applications to this project can be approved"}
                          disabled={!canApprove}
                          checked={checked}
                          onChange={() => application && setSelected((list) => (list.includes(application.id) ? list.filter((x) => x !== application.id) : [...list, application.id]))}
                          className="size-4 rounded border-line-strong accent-brand disabled:opacity-30"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-[10px] font-semibold text-ink-soft">
                            {initialsOf(v.name)}
                          </span>
                          <div className="min-w-0">
                            <p className="font-medium text-ink">{v.name}</p>
                            <p className="truncate text-xs text-muted">{v.email ?? v.location}</p>
                          </div>
                        </div>
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex max-w-56 flex-wrap gap-1">
                          {v.skills.slice(0, 3).map((s) => (
                            <SkillTag key={s} tone={required.includes(s) ? "brand" : undefined}>
                              {s}
                            </SkillTag>
                          ))}
                          {v.skills.length > 3 && <SkillTag>+{v.skills.length - 3}</SkillTag>}
                          {v.skills.length === 0 && <span className="text-xs text-faint">None listed</span>}
                        </div>
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">
                        {v.years === null ? "—" : `${v.years} ${v.years === 1 ? "year" : "years"}`}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">
                        {required.length ? `${skillMatch(v.skills, required)} / ${required.length}` : "—"}
                      </td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {canApprove ? (
                          <Button
                            size="sm"
                            variant="brand"
                            loading={approvingId === application.id}
                            disabled={busy || (approvingId !== null && approvingId !== application.id)}
                            onClick={() => approveOne(application)}
                          >
                            Approve
                          </Button>
                        ) : application ? (
                          <Badge tone={status.tone}>{status.label}</Badge>
                        ) : (
                          // The backend has no invitation API yet
                          <Button size="sm" variant="outline" onClick={() => notify("Inviting volunteers is coming soon.")}>
                            Invite
                          </Button>
                        )}
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                      {pool.length ? "No volunteers match these filters." : "No volunteers have joined Tandem yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
            <Link href={`/coordinator/applications${projectId ? `?project=${projectId}` : ""}`} className="rounded font-medium text-brand hover:underline">
              Review applications in detail →
            </Link>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={current === 0} onClick={() => setPage(current - 1)}>
                  ‹ Prev
                </Button>
                <span className="px-1">
                  {current + 1} / {pages}
                </span>
                <Button size="sm" variant="ghost" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
                  Next ›
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
