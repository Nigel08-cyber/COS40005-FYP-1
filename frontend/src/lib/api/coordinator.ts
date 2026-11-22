/*
  Data for the Project Coordinator workspace (wireframe 23a): My projects, Volunteers, Applications and Assignments.
  The backend has no volunteer directory, so the volunteer pool is everyone who applied to the coordinator's projects.
*/
import { api, utcToLocal } from "@/lib/api/http";
import { type ProjectApi, getApplications, getEvents } from "@/lib/api/projects";
import type { ApplicationItem, ProjectStatus } from "@/lib/staffTypes";

export interface WorkspaceSession {
  id: number;
  /** Malaysia local time, "YYYY-MM-DDTHH:mm" */
  start: string;
  end: string;
  venue: string;
  capacity: number | null;
  registered: number;
  waitlisted: number;
  status: string;
}

export interface WorkspaceProject {
  id: string;
  title: string;
  status: ProjectStatus;
  location: string;
  needed: number | null;
  requiredSkills: string[];
  /** Active and completed sessions, earliest first */
  sessions: WorkspaceSession[];
}

export interface CoordinatorWorkspace {
  projects: WorkspaceProject[];
  applications: ApplicationItem[];
}

export const localNow = () => utcToLocal(new Date().toISOString().slice(0, 19));

/** The session running now or coming next. */
export const nextSession = (p: WorkspaceProject, now = localNow()) =>
  p.sessions.find((s) => s.status === "active" && s.end >= now) ?? null;

export const approvedCount = (applications: ApplicationItem[], projectId: string) =>
  applications.filter((a) => a.projectId === projectId && a.status === "approved").length;

/** How many of the project's required skills the volunteer has. */
export function skillMatch(skills: string[] | null, required: string[]) {
  const mine = new Set((skills ?? []).map((s) => s.toLowerCase()));
  return required.filter((s) => mine.has(s.toLowerCase())).length;
}

export async function getCoordinatorWorkspace(): Promise<CoordinatorWorkspace> {
  const [coordinated, applications] = await Promise.all([
    api<ProjectApi[]>("/me/coordinated-projects"),
    getApplications("coordinator"),
  ]);
  const projects = await Promise.all(
    coordinated
      .filter((p) => p.status !== "draft")
      .map(async (p): Promise<WorkspaceProject> => {
        const [events, skills] = await Promise.all([
          getEvents(p.project_id),
          api<{ skill_name: string }[]>(`/projects/${p.project_id}/skills`),
        ]);
        return {
          id: String(p.project_id),
          title: p.title,
          status: p.status,
          location: p.location ?? "",
          needed: p.volunteers_needed,
          requiredSkills: skills.map((s) => s.skill_name),
          sessions: events
            .filter((e) => e.status === "active" || e.status === "completed")
            .map((e) => ({
              id: e.event_id,
              start: utcToLocal(e.start_datetime),
              end: utcToLocal(e.end_datetime),
              venue: e.venue ?? "",
              capacity: e.capacity,
              registered: e.registered_count,
              waitlisted: e.waitlist_count,
              status: e.status,
            }))
            .sort((a, b) => a.start.localeCompare(b.start)),
        };
      }),
  );
  return { projects, applications: applications.applications };
}
