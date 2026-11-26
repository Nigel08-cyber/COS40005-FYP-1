"use client";

/* Page bodies for the Project Coordinator pages: each loads its data in the browser (the access token lives there). */
import { useSearchParams } from "next/navigation";
import { ProjectDetails, ProjectNotFound } from "@/components/staff/ProjectDetails";
import { DataView } from "@/components/volunteer/DataView";
import { getStaffEvents } from "@/lib/api/attendance";
import { getCoordinatorWorkspace, getVolunteerDirectory } from "@/lib/api/coordinator";
import { getApplications, getCoordinatedProjects, getProjectDetail } from "@/lib/api/projects";
import { AssignmentsPage } from "./AssignmentsPage";
import { AttendanceBoard } from "./AttendanceBoard";
import { CoordinatorApplications } from "./CoordinatorApplications";
import { CoordinatorDashboard } from "./CoordinatorDashboard";
import { FeedbackBoard } from "./FeedbackBoard";
import { MyProjects } from "./MyProjects";
import { VolunteersPage } from "./VolunteersPage";

export function CoordinatorDashboardView() {
  return (
    <DataView load={() => Promise.all([getCoordinatedProjects(), getApplications("coordinator"), getStaffEvents()])}>
      {([projects, applications, events]) => (
        <CoordinatorDashboard projects={projects} applications={applications} events={events} />
      )}
    </DataView>
  );
}

export function CoordinatorAttendanceView() {
  const initialEventId = Number(useSearchParams().get("event")) || null;
  return (
    <DataView load={getStaffEvents}>
      {(events) => <AttendanceBoard events={events} initialEventId={initialEventId} />}
    </DataView>
  );
}

export function CoordinatorFeedbackView() {
  return <DataView load={getStaffEvents}>{(events) => <FeedbackBoard events={events} />}</DataView>;
}

export function MyProjectsView() {
  return <DataView load={getCoordinatorWorkspace}>{(data) => <MyProjects data={data} />}</DataView>;
}

export function CoordinatorProjectView({ id }: { id: string }) {
  return (
    <DataView load={() => getProjectDetail(id, "coordinator")}>
      {(data) => (data.project ? <ProjectDetails data={data} /> : <ProjectNotFound backHref="/coordinator/projects" />)}
    </DataView>
  );
}

export function CoordinatorVolunteersView() {
  const initialProjectId = useSearchParams().get("project");
  return (
    <DataView load={() => Promise.all([getCoordinatorWorkspace(), getVolunteerDirectory()])}>
      {([data, directory]) => <VolunteersPage data={data} directory={directory} initialProjectId={initialProjectId} />}
    </DataView>
  );
}

export function CoordinatorApplicationsView() {
  const initialProjectId = useSearchParams().get("project");
  return (
    <DataView load={getCoordinatorWorkspace}>
      {(data) => <CoordinatorApplications data={data} initialProjectId={initialProjectId} />}
    </DataView>
  );
}

export function CoordinatorAssignmentsView() {
  const initialProjectId = useSearchParams().get("project");
  return (
    <DataView load={getCoordinatorWorkspace}>
      {(data) => <AssignmentsPage data={data} initialProjectId={initialProjectId} />}
    </DataView>
  );
}
