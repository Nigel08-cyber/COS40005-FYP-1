"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import { ProgressBar } from "@/components/ui/ProgressBar";
import { Tabs } from "@/components/ui/Tabs";
import { type CoordinatorWorkspace, type WorkspaceProject, approvedCount, localNow, nextSession } from "@/lib/api/coordinator";
import { downloadCsv } from "@/lib/csv";
import { formatShortDate, formatTimeRange } from "@/lib/format";

type Tab = "active" | "upcoming" | "completed";

/** Below this share of filled spots a project "needs volunteers" (same rule as the NGO tables). */
const OPEN_FILL_RATIO = 0.6;
const UPCOMING_AFTER_DAYS = 7;

const addDays = (local: string, days: number) => {
  const d = new Date(`${local.slice(0, 16)}:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 16);
};

function tabOf(p: WorkspaceProject, now: string): Tab {
  if (p.status !== "active") return "completed";
  const first = p.sessions.find((s) => s.status === "active" && s.end >= now);
  return first && first.start > addDays(now, UPCOMING_AFTER_DAYS) ? "upcoming" : "active";
}

/** Wireframe 23a-1 · Projects assigned to the coordinator, with shortcuts to each task. */
export function MyProjects({ data }: { data: CoordinatorWorkspace }) {
  const [now] = useState(localNow);
  const groups = useMemo(() => {
    const out: Record<Tab, WorkspaceProject[]> = { active: [], upcoming: [], completed: [] };
    for (const p of data.projects) out[tabOf(p, now)].push(p);
    const when = (p: WorkspaceProject) => nextSession(p, now)?.start ?? p.sessions.at(-1)?.start ?? "9999";
    out.active.sort((a, b) => when(a).localeCompare(when(b)));
    out.upcoming.sort((a, b) => when(a).localeCompare(when(b)));
    out.completed.sort((a, b) => when(b).localeCompare(when(a)));
    return out;
  }, [data.projects, now]);
  const [tab, setTab] = useState<Tab>(groups.active.length || !groups.upcoming.length ? "active" : "upcoming");

  const open = data.projects.filter((p) => p.status === "active");
  const pending = data.applications.filter((a) => a.status === "pending").length;
  const approved = open.reduce((sum, p) => sum + approvedCount(data.applications, p.id), 0);
  const weekEnd = addDays(now, UPCOMING_AFTER_DAYS);
  const thisWeek = open
    .flatMap((p) => p.sessions)
    .filter((s) => s.status === "active" && s.end >= now && s.start <= weekEnd)
    .sort((a, b) => a.start.localeCompare(b.start));

  const stats = [
    { label: "Assigned projects", value: data.projects.length, note: `${open.length} active` },
    { label: "Pending applications", value: pending, note: pending ? "review needed" : "all reviewed", warn: pending > 0 },
    { label: "Volunteers approved", value: approved, note: "across active projects" },
    { label: "Sessions this week", value: thisWeek.length, note: thisWeek[0] ? `next: ${formatShortDate(thisWeek[0].start)}` : "none scheduled" },
  ];

  const exportList = () => {
    downloadCsv("tandem-my-projects.csv", [
      ["Project", "Status", "Next session", "Location", "Approved volunteers", "Volunteers needed", "Pending applications"],
      ...data.projects.map((p) => {
        const next = nextSession(p, now);
        return [
          p.title,
          p.status,
          next ? `${next.start.slice(0, 10)} ${formatTimeRange(next.start, next.end)}` : "",
          p.location,
          approvedCount(data.applications, p.id),
          p.needed ?? "",
          data.applications.filter((a) => a.projectId === p.id && a.status === "pending").length,
        ];
      }),
    ]);
  };

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader
        title="My projects"
        subtitle="Projects assigned to you"
        actions={
          <Button variant="outline" disabled={!data.projects.length} onClick={exportList}>
            Export
          </Button>
        }
      />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} interactive className="p-4">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight">{s.value}</p>
            <p className={s.warn ? "mt-1 text-xs text-warning" : "mt-1 text-xs text-muted"}>{s.note}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6">
        <Tabs
          id="coordinator-projects"
          items={[
            { value: "active", label: `Active (${groups.active.length})` },
            { value: "upcoming", label: `Upcoming (${groups.upcoming.length})` },
            { value: "completed", label: `Completed (${groups.completed.length})` },
          ]}
          value={tab}
          onChange={setTab}
        />
      </div>

      <div className="mt-4 space-y-4">
        {groups[tab].map((p) => (
          <ProjectCard key={p.id} project={p} data={data} now={now} />
        ))}
        {groups[tab].length === 0 && (
          <Card className="p-8 text-center text-sm text-muted">
            {data.projects.length
              ? `No ${tab} projects.`
              : "No projects are assigned to you yet. Your NGO administrator assigns coordinators to projects."}
          </Card>
        )}
      </div>
    </div>
  );
}

function ProjectCard({ project: p, data, now }: { project: WorkspaceProject; data: CoordinatorWorkspace; now: string }) {
  const next = nextSession(p, now);
  const shown = next ?? p.sessions.at(-1) ?? null;
  const approved = approvedCount(data.applications, p.id);
  const pending = data.applications.filter((a) => a.projectId === p.id && a.status === "pending").length;
  const fill = p.needed ? approved / p.needed : 0;
  const details = [
    shown ? `${formatShortDate(shown.start)} · ${formatTimeRange(shown.start, shown.end)}` : "No date set",
    p.sessions.length > 1 ? `${p.sessions.length} sessions` : "",
    p.location,
  ]
    .filter(Boolean)
    .join(" · ");

  return (
    <Card className="p-5">
      <div className="flex flex-col gap-4 md:flex-row md:items-center md:justify-between">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <Link href={`/coordinator/projects/${p.id}`} className="rounded font-semibold text-ink hover:text-brand hover:underline">
              {p.title}
            </Link>
            {p.status === "active" ? (
              <Badge tone={fill >= OPEN_FILL_RATIO ? "success" : "warning"}>{fill >= OPEN_FILL_RATIO ? "Open" : "Needs volunteers"}</Badge>
            ) : (
              <Badge tone={p.status === "completed" ? "brand" : "danger"}>{p.status === "completed" ? "Completed" : "Cancelled"}</Badge>
            )}
          </div>
          <p className="mt-1 text-xs text-muted">{details}</p>
          <div className="mt-3 max-w-md">
            <div className="mb-1.5 flex justify-between text-xs">
              <span className="font-medium">Volunteers</span>
              <span className="text-muted">
                {approved}/{p.needed ?? "–"} volunteers
              </span>
            </div>
            <ProgressBar value={approved} max={p.needed ?? Math.max(approved, 1)} />
          </div>
          {pending > 0 && (
            <div className="mt-3">
              <Badge tone="warning">
                {pending} pending {pending === 1 ? "application" : "applications"}
              </Badge>
            </div>
          )}
        </div>

        <div className="grid shrink-0 grid-cols-1 gap-2 sm:grid-cols-3 md:w-44 md:grid-cols-1">
          <Button href={`/coordinator/applications?project=${p.id}`} size="sm" variant="outline">
            Review applications
          </Button>
          <Button href={`/coordinator/assignments?project=${p.id}`} size="sm" variant="outline">
            Assignments
          </Button>
          <Button href={next ? `/coordinator/attendance?event=${next.id}` : "/coordinator/attendance"} size="sm" variant="outline">
            Attendance
          </Button>
        </div>
      </div>
    </Card>
  );
}
