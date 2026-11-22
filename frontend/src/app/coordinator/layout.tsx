import { StaffShell, type StaffLink } from "@/components/staff/StaffShell";

// Links without href have no wireframe yet and are shown as "coming soon".
const sideLinks: StaffLink[] = [
  { label: "Dashboard", href: "/coordinator/dashboard" },
  { label: "My projects", href: "/coordinator/projects" },
  { label: "Volunteers", href: "/coordinator/volunteers" },
  { label: "Applications", href: "/coordinator/applications" },
  { label: "Assignments", href: "/coordinator/assignments" },
  { label: "AI recommendations" },
  { label: "Attendance", href: "/coordinator/attendance" },
  { label: "Feedback", href: "/coordinator/feedback" },
];

export default function CoordinatorLayout({ children }: { children: React.ReactNode }) {
  return (
    <StaffShell
      allowedRoles={["project_coordinator", "ngo_admin", "system_admin"]}
      homeHref="/coordinator/projects"
      sideTitle="Coordinator"
      sideLinks={sideLinks}
    >
      {children}
    </StaffShell>
  );
}
