"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import type { StaffEvent } from "@/lib/api/attendance";
import { todayInMalaysia, utcToLocal } from "@/lib/api/http";
import { formatShortDate, formatTimeRange } from "@/lib/format";
import type { ApplicationsData, CoordinatorProjectsData } from "@/lib/staffTypes";

const LIST_LIMIT = 5;

/** Coordinator home: today's work, the next sessions and the applications waiting for a decision. */
export function CoordinatorDashboard({
  projects,
  applications,
  events,
}: {
  projects: CoordinatorProjectsData;
  applications: ApplicationsData;
  events: StaffEvent[];
}) {
  const today = todayInMalaysia();
  const now = utcToLocal(new Date().toISOString().slice(0, 19));
  const upcoming = events.filter((e) => e.status === "active" && e.end >= now);
  const sessionsToday = upcoming.filter((e) => e.start.slice(0, 10) === today);
  const pending = applications.applications.filter((a) => a.status === "pending");

  const stats = [
    { label: "Active projects", value: projects.projects.filter((p) => p.state === "active").length, note: "you coordinate" },
    { label: "Applications to review", value: pending.length, note: pending.length ? "waiting for you" : "all reviewed" },
    { label: "Sessions today", value: sessionsToday.length, note: "open attendance on the day" },
    { label: "Upcoming sessions", value: upcoming.length, note: "including today" },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Dashboard" subtitle="Your sessions and applications at a glance" />

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {stats.map((s) => (
          <Card key={s.label} interactive className="p-4">
            <p className="text-xs text-muted">{s.label}</p>
            <p className="mt-1 text-3xl font-bold tracking-tight">{s.value}</p>
            <p className="mt-1 text-xs text-muted">{s.note}</p>
          </Card>
        ))}
      </div>

      <div className="mt-6 grid gap-4 lg:grid-cols-[1.4fr_1fr]">
        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Next sessions</CardTitle>
            <Link href="/coordinator/projects" className="rounded text-xs font-medium text-brand hover:text-brand-hover">
              My projects →
            </Link>
          </div>
          {upcoming.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No upcoming sessions.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {upcoming.slice(0, LIST_LIMIT).map((e) => (
                <li key={e.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
                  <span className="min-w-0">
                    <span className="flex flex-wrap items-center gap-2 text-sm font-medium text-ink">
                      {e.title}
                      {e.start.slice(0, 10) === today && <Badge tone="brand">Today</Badge>}
                    </span>
                    <span className="block text-xs text-muted">
                      {[`${formatShortDate(e.start)} · ${formatTimeRange(e.start, e.end)}`, e.venue].filter(Boolean).join(" · ")}
                    </span>
                  </span>
                  <Button href={`/coordinator/attendance?event=${e.id}`} size="sm" variant="outline">
                    Open attendance
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Applications to review</CardTitle>
            <Link href="/coordinator/applications" className="rounded text-xs font-medium text-brand hover:text-brand-hover">
              View all →
            </Link>
          </div>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm text-muted">No applications are waiting.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {pending.slice(0, LIST_LIMIT).map((a) => (
                <li key={a.id} className="py-2.5">
                  <p className="truncate text-sm font-medium text-ink">{a.volunteer}</p>
                  <p className="truncate text-xs text-muted">{a.projectTitle}</p>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>
    </div>
  );
}
