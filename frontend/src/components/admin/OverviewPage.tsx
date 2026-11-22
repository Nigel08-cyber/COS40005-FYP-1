"use client";

import Link from "next/link";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Card, CardTitle } from "@/components/ui/Card";
import { PageHeader } from "@/components/ui/PageHeader";
import type { AdminOrganisationsData, AdminUserRole, AdminUsersData } from "@/lib/staffTypes";
import { RecentActivityCard } from "./AuditLogPage";

const ROLE_LABELS: Record<AdminUserRole, string> = {
  system_admin: "System admins",
  ngo_admin: "NGO admins",
  project_coordinator: "Coordinators",
  volunteer: "Volunteers",
};

const formatHours = (h: number) => (Number.isInteger(h) ? h.toLocaleString("en-US") : h.toFixed(1));

/** System admin home: the state of the platform and what needs attention. */
export function OverviewPage({ organisations, users }: { organisations: AdminOrganisationsData; users: AdminUsersData }) {
  const orgs = organisations.organisations;
  const pending = orgs.filter((o) => o.status === "pending");
  const activeUsers = users.users.filter((u) => u.status === "active").length;
  const suspended = users.users.filter((u) => u.status === "suspended").length;
  const hours = orgs.reduce((sum, o) => sum + o.hoursThisMonth, 0);

  const stats = [
    { label: "Users", value: users.users.length, note: `${activeUsers} active` },
    { label: "Organisations", value: orgs.length, note: `${orgs.filter((o) => o.status === "active").length} verified` },
    { label: "Active projects", value: organisations.activeProjects, note: "across all NGOs" },
    { label: "Volunteer hours (month)", value: formatHours(hours), note: "logged this month" },
  ];

  return (
    <div className="mx-auto max-w-6xl">
      <PageHeader title="Overview" subtitle="The state of the platform at a glance" />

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
            <CardTitle>Organisations waiting for approval</CardTitle>
            <Badge tone={pending.length ? "warning" : "neutral"}>{pending.length}</Badge>
          </div>
          {pending.length === 0 ? (
            <p className="mt-3 text-sm text-muted">Nothing is waiting for approval.</p>
          ) : (
            <ul className="mt-2 divide-y divide-line">
              {pending.slice(0, 5).map((o) => (
                <li key={o.id} className="flex items-center justify-between gap-3 py-2.5">
                  <span className="min-w-0">
                    <span className="block truncate text-sm font-medium text-ink">{o.name}</span>
                    <span className="block truncate text-xs text-muted">{o.administrator || "No administrator"}</span>
                  </span>
                  <Button href="/admin/organisations" size="sm" variant="outline">
                    Review
                  </Button>
                </li>
              ))}
            </ul>
          )}
        </Card>

        <Card className="p-5">
          <div className="flex items-center justify-between gap-3">
            <CardTitle>Users by role</CardTitle>
            <Link href="/admin/users" className="rounded text-xs font-medium text-brand hover:text-brand-hover">
              Manage users →
            </Link>
          </div>
          <dl className="mt-2 divide-y divide-line text-sm">
            {(Object.keys(ROLE_LABELS) as AdminUserRole[]).map((role) => (
              <div key={role} className="flex justify-between gap-3 py-2">
                <dt className="text-ink-soft">{ROLE_LABELS[role]}</dt>
                <dd className="font-medium text-ink">{users.users.filter((u) => u.roles.includes(role)).length}</dd>
              </div>
            ))}
            <div className="flex justify-between gap-3 py-2">
              <dt className="text-ink-soft">Suspended accounts</dt>
              <dd className="font-medium text-ink">{suspended}</dd>
            </div>
          </dl>
        </Card>
      </div>

      <RecentActivityCard className="mt-4" />
    </div>
  );
}
