"use client";

import { useState } from "react";
import Link from "next/link";
import { Badge, type Tone } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { Select } from "@/components/ui/Fields";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { type RosterRow, type RosterStatus, getEventRoster } from "@/lib/api/attendance";
import { type CoordinatorWorkspace, type WorkspaceProject, type WorkspaceSession, nextSession } from "@/lib/api/coordinator";
import { utcToLocal } from "@/lib/api/http";
import { downloadCsv } from "@/lib/csv";
import { formatShortDate, formatTime, formatTimeRange } from "@/lib/format";
import { useAsync } from "@/lib/useAsync";
import { initialsOf } from "@/lib/useSessionGuard";

const STATUS: Record<RosterStatus, { tone: Tone; label: string }> = {
  not_arrived: { tone: "brand", label: "Registered" },
  checked_in: { tone: "success", label: "Checked in" },
  checked_out: { tone: "neutral", label: "Checked out" },
  absent: { tone: "danger", label: "Absent" },
};

const sessionLabel = (s: WorkspaceSession) => `${formatShortDate(s.start)} · ${formatTimeRange(s.start, s.end)}`;

/** Wireframe 23a-4 · Who is registered for each session of a project. */
export function AssignmentsPage({ data, initialProjectId }: { data: CoordinatorWorkspace; initialProjectId: string | null }) {
  const projects = data.projects.filter((p) => p.sessions.length > 0);
  const firstProject = projects.find((p) => p.id === initialProjectId) ?? projects.find((p) => nextSession(p)) ?? projects[0] ?? null;
  const [projectId, setProjectId] = useState(firstProject?.id ?? "");
  const project = projects.find((p) => p.id === projectId) ?? null;
  const [sessionId, setSessionId] = useState((firstProject && (nextSession(firstProject) ?? firstProject.sessions[0])?.id) ?? 0);
  const session = project?.sessions.find((s) => s.id === sessionId) ?? null;

  if (!project || !session) {
    return (
      <div className="mx-auto max-w-6xl">
        <PageHeader title="Assignments" subtitle="See who is registered for each session" />
        <Card className="p-8 text-center text-sm text-muted">
          No sessions yet. Assignments appear once one of your projects has a published date.
        </Card>
      </div>
    );
  }

  const chooseProject = (id: string) => {
    const next = projects.find((p) => p.id === id);
    if (!next) return;
    setProjectId(id);
    setSessionId((nextSession(next) ?? next.sessions[0]).id);
  };

  return <Assignments key={session.id} data={data} projects={projects} project={project} session={session} onProject={chooseProject} onSession={setSessionId} />;
}

function Assignments({
  data,
  projects,
  project,
  session,
  onProject,
  onSession,
}: {
  data: CoordinatorWorkspace;
  projects: WorkspaceProject[];
  project: WorkspaceProject;
  session: WorkspaceSession;
  onProject: (id: string) => void;
  onSession: (id: number) => void;
}) {
  const { data: roster, error, reload } = useAsync(() => getEventRoster(session.id));
  const rows = roster?.rows ?? [];
  const registeredIds = new Set(rows.map((r) => r.user_id));
  const notRegistered = data.applications.filter(
    (a) => a.projectId === project.id && a.status === "approved" && !registeredIds.has(a.volunteerId),
  );
  const capacity = session.capacity ?? project.needed;
  const registered = roster?.registered ?? session.registered;

  const exportList = () => {
    const name = project.title.trim().replace(/\s+/g, "-").toLowerCase();
    downloadCsv(`tandem-assignments-${name}-${session.start.slice(0, 10)}.csv`, [
      ["Volunteer", "Email", "Date", "Shift", "Status", "Check-in", "Check-out", "Hours"],
      ...rows.map((r) => [
        r.full_name,
        r.email,
        session.start.slice(0, 10),
        formatTimeRange(session.start, session.end),
        STATUS[r.status].label,
        r.check_in_time ? formatTime(utcToLocal(r.check_in_time)) : "",
        r.check_out_time ? formatTime(utcToLocal(r.check_out_time)) : "",
        r.hours_served ?? "",
      ]),
    ]);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="Assignments"
        subtitle="See who is registered for each session"
        actions={
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" disabled={!rows.length} onClick={exportList}>
              Export list
            </Button>
            <Button href={`/coordinator/volunteers?project=${project.id}`} variant="primary">
              + Add volunteer
            </Button>
          </div>
        }
      />

      <Card className="mb-4 grid items-center gap-4 p-4 md:grid-cols-[1fr_1fr_220px]">
        <Select
          label="Choose a project"
          value={project.id}
          onChange={onProject}
          options={projects.map((p) => ({ value: p.id, label: p.title }))}
        />
        <Select
          label="Choose a session"
          value={String(session.id)}
          onChange={(v) => onSession(Number(v))}
          options={project.sessions.map((s) => ({ value: String(s.id), label: sessionLabel(s) }))}
        />
        <div>
          <div className="mb-1.5 flex justify-between text-xs">
            <span className="font-medium">Capacity</span>
            <span className="text-muted">
              {registered}/{capacity ?? "–"} volunteers
            </span>
          </div>
          <ProgressBar value={registered} max={capacity ?? Math.max(registered, 1)} />
        </div>
      </Card>

      <div className="grid items-start gap-4 lg:grid-cols-[1fr_300px]">
        <div className="min-w-0">
          <div className="overflow-x-auto rounded-lg border border-line bg-surface">
            <table className="w-full text-left text-sm">
              <thead className="bg-canvas text-xs text-muted">
                <tr>
                  {["Volunteer", "Shift", "Check-in", "Status"].map((c) => (
                    <th key={c} className="whitespace-nowrap px-4 py-2.5 font-medium">
                      {c}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {rows.map((r) => (
                  <Row key={r.user_id} row={r} session={session} />
                ))}
                {!roster && !error && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted" aria-busy="true">
                      Loading…
                    </td>
                  </tr>
                )}
                {error && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center">
                      <p role="alert" className="text-sm text-danger">
                        {error}
                      </p>
                      <Button className="mt-3" onClick={reload}>
                        Try again
                      </Button>
                    </td>
                  </tr>
                )}
                {roster && rows.length === 0 && (
                  <tr>
                    <td colSpan={4} className="px-4 py-8 text-center text-sm text-muted">
                      No volunteers are registered for this session yet.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <div className="mt-3 flex items-center justify-between gap-3 text-xs text-muted">
            <span>
              {rows.length} registered{session.waitlisted > 0 ? ` · ${session.waitlisted} on the waitlist` : ""}
            </span>
            <Link href={`/coordinator/volunteers?project=${project.id}`} className="rounded font-medium text-brand hover:underline">
              Need more? Find volunteers →
            </Link>
          </div>
        </div>

        <aside className="space-y-4">
          <Card className="p-5">
            <CardTitle>Approved, not registered</CardTitle>
            <p className="text-xs text-muted">Approved for this project but not signed up for this date</p>
            {notRegistered.length ? (
              <ul className="mt-3 divide-y divide-line">
                {notRegistered.map((a) => (
                  <li key={a.id} className="py-2">
                    <p className="truncate text-sm font-medium text-ink">{a.volunteer}</p>
                    {a.email && (
                      <a href={`mailto:${a.email}`} className="block truncate text-xs text-brand hover:underline">
                        {a.email}
                      </a>
                    )}
                  </li>
                ))}
              </ul>
            ) : (
              <p className="mt-3 text-sm text-muted">{roster ? "Everyone approved has registered." : "Loading…"}</p>
            )}
          </Card>

          <Card className="p-5">
            <CardTitle>Attendance</CardTitle>
            <p className="text-xs text-muted">Monitor check-ins on the day</p>
            <Button href={`/coordinator/attendance?event=${session.id}`} variant="outline" className="mt-3 w-full">
              Open attendance &amp; QR
            </Button>
          </Card>
        </aside>
      </div>
    </div>
  );
}

function Row({ row: r, session }: { row: RosterRow; session: WorkspaceSession }) {
  return (
    <tr className="transition-colors hover:bg-brand-soft/40">
      <td className="px-4 py-2.5">
        <div className="flex items-center gap-2.5">
          <span className="flex size-8 shrink-0 items-center justify-center rounded-full bg-canvas text-[10px] font-semibold text-ink-soft">
            {initialsOf(r.full_name)}
          </span>
          <div className="min-w-0">
            <p className="font-medium text-ink">{r.full_name}</p>
            <p className="truncate text-xs text-muted">{r.email}</p>
          </div>
        </div>
      </td>
      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{formatTimeRange(session.start, session.end)}</td>
      <td className="whitespace-nowrap px-4 py-2.5 text-ink-soft">{r.check_in_time ? formatTime(utcToLocal(r.check_in_time)) : "—"}</td>
      <td className="px-4 py-2.5">
        <Badge tone={STATUS[r.status].tone}>{STATUS[r.status].label}</Badge>
      </td>
    </tr>
  );
}
