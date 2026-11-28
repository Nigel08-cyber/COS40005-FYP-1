"use client";

import { useMemo, useState } from "react";
import { Badge, SkillTag, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { Select, TextArea } from "@/components/ui/Fields";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Tabs } from "@/components/ui/Tabs";
import { ConfirmButton } from "@/components/staff/ConfirmButton";
import { useStaff } from "@/components/staff/StaffShell";
import { type CoordinatorWorkspace, approvedCount, skillMatch } from "@/lib/api/coordinator";
import { errorMessage, shortDay } from "@/lib/api/http";
import { decideApplication } from "@/lib/api/projects";
import { cx } from "@/lib/format";
import type { ApplicationItem, ApplicationStatus } from "@/lib/staffTypes";
import { initialsOf } from "@/lib/useSessionGuard";

const PAGE_SIZE = 10;
const NOTE_MAX = 500;

const STATUS: Record<ApplicationStatus, { tone: Tone; label: string }> = {
  pending: { tone: "warning", label: "Pending" },
  approved: { tone: "success", label: "Approved" },
  rejected: { tone: "danger", label: "Rejected" },
  withdrawn: { tone: "neutral", label: "Withdrawn" },
};
const TABS: ApplicationStatus[] = ["pending", "approved", "rejected", "withdrawn"];

/** Wireframe 23a-3 · Review applications one by one or in bulk. */
export function CoordinatorApplications({ data, initialProjectId }: { data: CoordinatorWorkspace; initialProjectId: string | null }) {
  const { notify } = useStaff();
  const [selected, setSelected] = useState<number[]>([]);
  const [items, setItems] = useState(data.applications);
  // Next keeps visited pages alive and reloads their data on return, so take in the fresh list
  const [loaded, setLoaded] = useState(data.applications);
  if (loaded !== data.applications) {
    setLoaded(data.applications);
    setItems(data.applications);
    setSelected([]);
  }
  const [project, setProject] = useState(data.projects.some((p) => p.id === initialProjectId) ? initialProjectId! : "");
  const inScope = items.filter((a) => !project || a.projectId === project);
  const [tab, setTab] = useState<ApplicationStatus>(
    data.applications.some((a) => (!project || a.projectId === project) && a.status === "pending") ? "pending" : "approved",
  );
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(0);
  const [activeId, setActiveId] = useState<number | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState<"approved" | "rejected" | "bulk" | null>(null);
  const [error, setError] = useState<string | null>(null);

  const requiredFor = useMemo(() => new Map(data.projects.map((p) => [p.id, p.requiredSkills])), [data.projects]);
  const shown = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((a) => {
      if (a.status !== tab || (project && a.projectId !== project)) return false;
      return !q || [a.volunteer, a.email ?? "", a.projectTitle, ...(a.skills ?? [])].join(" ").toLowerCase().includes(q);
    });
  }, [items, tab, project, query]);

  const pages = Math.max(1, Math.ceil(shown.length / PAGE_SIZE));
  const current = Math.min(page, pages - 1);
  const rows = shown.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE);
  const active = shown.find((a) => a.id === activeId) ?? shown[0] ?? null;
  const pendingOnPage = rows.filter((a) => a.status === "pending");
  const allChecked = pendingOnPage.length > 0 && pendingOnPage.every((a) => selected.includes(a.id));

  const resetView = () => {
    setPage(0);
    setSelected([]);
    setActiveId(null);
    setNote("");
    setError(null);
  };

  const apply = (id: number, r: Awaited<ReturnType<typeof decideApplication>>) => {
    setItems((list) =>
      list.map((a) => (a.id === id ? { ...a, status: r.status, note: r.note, decidedOn: r.decidedOn, decidedBy: "you" } : a)),
    );
  };

  const decideOne = async (a: ApplicationItem, decision: "approved" | "rejected") => {
    setBusy(decision);
    setError(null);
    try {
      apply(a.id, await decideApplication(a.id, decision, decision === "rejected" ? note : undefined));
      setSelected((list) => list.filter((x) => x !== a.id));
      setActiveId(null);
      setNote("");
      notify(decision === "approved" ? `${a.volunteer} approved. They can now register for sessions.` : `${a.volunteer} rejected.`);
    } catch (e) {
      setError(errorMessage(e));
    } finally {
      setBusy(null);
    }
  };

  const decideSelected = async (decision: "approved" | "rejected") => {
    setBusy("bulk");
    setError(null);
    let done = 0;
    let failed = 0;
    for (const id of selected) {
      try {
        apply(id, await decideApplication(id, decision));
        done += 1;
      } catch {
        failed += 1;
      }
    }
    setSelected([]);
    setActiveId(null);
    setBusy(null);
    const verb = decision === "approved" ? "approved" : "rejected";
    notify(failed ? `${done} ${verb}, ${failed} could not be updated.` : `${done} ${done === 1 ? "application" : "applications"} ${verb}.`);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Applications"
        subtitle="Review volunteer applications for your projects"
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <ConfirmButton
              label="Reject selected"
              question={`Reject ${selected.length}?`}
              confirmLabel="Reject"
              disabled={!selected.length || !!busy}
              onConfirm={() => decideSelected("rejected")}
            />
            <Button variant="primary" disabled={!selected.length || !!busy} loading={busy === "bulk"} onClick={() => decideSelected("approved")}>
              Approve selected ({selected.length})
            </Button>
          </div>
        }
      />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <Tabs
          id="coordinator-applications"
          items={TABS.map((s) => ({ value: s, label: `${STATUS[s].label} (${inScope.filter((a) => a.status === s).length})` }))}
          value={tab}
          onChange={(v) => {
            setTab(v);
            resetView();
          }}
        />
        <div className="flex w-full flex-wrap gap-2 sm:w-auto">
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              setPage(0);
            }}
            placeholder="Search name, email or skill"
            aria-label="Search applications"
            className="h-10 w-full rounded-lg border border-line-strong bg-surface px-3 text-sm outline-none placeholder:text-faint hover:border-ink/30 focus:border-brand focus:ring-4 focus:ring-brand/10 sm:w-56"
          />
          <Select
            label="Filter by project"
            className="w-full sm:w-56"
            value={project}
            onChange={(v) => {
              setProject(v);
              resetView();
            }}
            options={[{ value: "", label: "Project: All my projects" }, ...data.projects.map((p) => ({ value: p.id, label: p.title }))]}
          />
        </div>
      </div>

      <div className="mt-4 grid items-start gap-4 lg:grid-cols-[1fr_330px]">
        <div className="min-w-0">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  <th className="w-10 px-4 py-2.5">
                    <input
                      type="checkbox"
                      aria-label="Select all on this page"
                      disabled={!pendingOnPage.length}
                      checked={allChecked}
                      onChange={() =>
                        setSelected((list) =>
                          allChecked
                            ? list.filter((id) => !pendingOnPage.some((a) => a.id === id))
                            : [...new Set([...list, ...pendingOnPage.map((a) => a.id)])],
                        )
                      }
                      className="size-4 rounded border-line-strong accent-brand disabled:opacity-30"
                    />
                  </th>
                  {["Volunteer", "Project", "Applied", "Skills match", "Status"].map((c) => (
                    <th key={c} className="whitespace-nowrap px-4 py-2.5 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((a) => {
                  const required = requiredFor.get(a.projectId) ?? [];
                  const matched = skillMatch(a.skills, required);
                  const isActive = active?.id === a.id;
                  return (
                    <tr
                      key={a.id}
                      tabIndex={0}
                      aria-selected={isActive}
                      onClick={() => {
                        setActiveId(a.id);
                        setNote("");
                        setError(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.target === e.currentTarget && (e.key === "Enter" || e.key === " ")) {
                          e.preventDefault();
                          setActiveId(a.id);
                          setNote("");
                        }
                      }}
                      className={cx(
                        "cursor-pointer outline-none transition-colors hover:bg-brand-soft/40 focus-visible:bg-brand-soft/60",
                        isActive && "bg-brand-soft/60",
                      )}
                    >
                      <td className="px-4 py-2.5" onClick={(e) => e.stopPropagation()}>
                        <input
                          type="checkbox"
                          aria-label={`Select ${a.volunteer}`}
                          disabled={a.status !== "pending"}
                          checked={selected.includes(a.id)}
                          onChange={() => setSelected((list) => (list.includes(a.id) ? list.filter((x) => x !== a.id) : [...list, a.id]))}
                          className="size-4 rounded border-line-strong accent-brand disabled:opacity-30"
                        />
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex items-center gap-2.5">
                          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-[10px] font-semibold text-ink-soft">
                            {initialsOf(a.volunteer)}
                          </span>
                          <span className="font-medium text-ink">{a.volunteer}</span>
                        </div>
                      </td>
                      <td className="px-4 py-2.5 text-ink-soft">{a.projectTitle}</td>
                      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{a.appliedOn ? shortDay(a.appliedOn) : "—"}</td>
                      <td className="whitespace-nowrap px-4 py-2.5">
                        {required.length ? (
                          <Badge tone={matched === required.length ? "success" : "warning"}>
                            {matched} / {required.length} skills
                          </Badge>
                        ) : (
                          <span className="text-faint">—</span>
                        )}
                      </td>
                      <td className="px-4 py-2.5">
                        <Badge tone={STATUS[a.status].tone}>{STATUS[a.status].label}</Badge>
                      </td>
                    </tr>
                  );
                })}
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={6} className="px-4 py-8 text-center text-sm text-muted">
                      {items.length ? "No applications match this view." : "No volunteers have applied yet."}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between text-xs text-muted">
            <span>
              {shown.length
                ? `${current * PAGE_SIZE + 1}–${current * PAGE_SIZE + rows.length} of ${shown.length}`
                : "0 applications"}
            </span>
            {pages > 1 && (
              <div className="flex items-center gap-1">
                <Button size="sm" variant="ghost" disabled={current === 0} onClick={() => setPage(current - 1)}>
                  ‹ Prev
                </Button>
                <Button size="sm" variant="ghost" disabled={current === pages - 1} onClick={() => setPage(current + 1)}>
                  Next ›
                </Button>
              </div>
            )}
          </div>
        </div>

        <aside className="lg:sticky lg:top-20">
          {active ? (
            <ApplicantPanel
              key={active.id}
              application={active}
              data={data}
              approved={approvedCount(items, active.projectId)}
              note={note}
              onNote={setNote}
              busy={busy}
              error={error}
              onDecide={(d) => decideOne(active, d)}
            />
          ) : (
            <Card className="p-6 text-center text-sm text-muted">Select an application to see its details.</Card>
          )}
        </aside>
      </div>
    </div>
  );
}

function ApplicantPanel({
  application: a,
  data,
  approved,
  note,
  onNote,
  busy,
  error,
  onDecide,
}: {
  application: ApplicationItem;
  data: CoordinatorWorkspace;
  approved: number;
  note: string;
  onNote: (v: string) => void;
  busy: "approved" | "rejected" | "bulk" | null;
  error: string | null;
  onDecide: (decision: "approved" | "rejected") => void;
}) {
  const project = data.projects.find((p) => p.id === a.projectId);
  const required = project?.requiredSkills ?? [];
  const mine = a.skills ?? [];
  const matched = skillMatch(mine, required);
  const remaining = project?.needed ? Math.max(0, project.needed - approved) : null;

  return (
    <Card className="p-5">
      <div className="flex items-center gap-3">
        <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-canvas text-sm font-semibold text-ink-soft">
          {initialsOf(a.volunteer)}
        </span>
        <div className="min-w-0">
          <p className="truncate font-semibold text-ink">{a.volunteer}</p>
          <p className="truncate text-xs text-muted">{[a.appliedOn ? `Applied ${shortDay(a.appliedOn)}` : "", a.projectTitle].filter(Boolean).join(" · ")}</p>
          {a.email && <a href={`mailto:${a.email}`} className="block truncate text-xs text-brand hover:underline">{a.email}</a>}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2">
        <div className="rounded-lg bg-canvas p-2.5">
          <p className="font-semibold text-ink">{a.yearsExperience === null ? "—" : `${a.yearsExperience} ${a.yearsExperience === 1 ? "yr" : "yrs"}`}</p>
          <p className="text-[11px] text-muted">Experience</p>
        </div>
        <div className="rounded-lg bg-brand-soft p-2.5">
          <p className="font-semibold text-brand">{required.length ? `${matched} / ${required.length}` : "—"}</p>
          <p className="text-[11px] text-muted">Skills match</p>
        </div>
      </div>

      <p className="mb-1.5 mt-4 text-xs font-medium">Skills</p>
      <div className="flex flex-wrap gap-1.5">
        {mine.map((s) => (
          <SkillTag key={s} tone={required.some((r) => r.toLowerCase() === s.toLowerCase()) ? "brand" : undefined}>
            {s}
          </SkillTag>
        ))}
        {mine.length === 0 && <span className="text-xs text-faint">No skills listed</span>}
      </div>
      {required.length > 0 && <p className="mt-2 text-[11px] text-muted">Project requires: {required.join(", ")}</p>}

      <div className="mt-4">
        <div className="mb-1.5 flex justify-between text-xs">
          <span className="font-medium">Spots filled</span>
          <span className="text-muted">
            {approved}/{project?.needed ?? "–"} volunteers
          </span>
        </div>
        <ProgressBar value={approved} max={project?.needed ?? Math.max(approved, 1)} />
        {a.status === "pending" && remaining !== null && (
          <p className="mt-1.5 text-[11px] text-muted">
            {remaining > 0 ? `Approving fills 1 of ${remaining} remaining ${remaining === 1 ? "spot" : "spots"}` : "All spots are already filled"}
          </p>
        )}
      </div>

      {a.status === "pending" ? (
        <>
          <div className="mt-4">
            <TextArea
              id="applicationNote"
              label="Reason / note (optional)"
              placeholder="Saved with the application if rejected"
              rows={3}
              value={note}
              onChange={(v) => onNote(v.slice(0, NOTE_MAX))}
            />
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {error}
            </p>
          )}
          <Button variant="brand" size="lg" className="mt-3 w-full" loading={busy === "approved"} disabled={!!busy} onClick={() => onDecide("approved")}>
            Approve application
          </Button>
          <Button variant="outline" size="lg" className="mt-2 w-full" loading={busy === "rejected"} disabled={!!busy} onClick={() => onDecide("rejected")}>
            Reject
          </Button>
        </>
      ) : (
        <p className="mt-4 rounded-lg bg-canvas px-3 py-2 text-xs text-ink-soft">
          {STATUS[a.status].label}
          {a.decidedBy ? ` by ${a.decidedBy}` : ""}
          {a.decidedOn ? ` on ${shortDay(a.decidedOn)}` : ""}
          {a.note ? ` · “${a.note}”` : ""}
        </p>
      )}
    </Card>
  );
}
