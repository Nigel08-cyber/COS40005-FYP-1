/*
  Data for the Project Coordinator workspace (wireframe 23a): My projects, Volunteers, Applications and Assignments.
  The Volunteers page also loads GET /volunteers, so it lists everyone on Tandem, not only applicants.
*/
import { ApiError, api, utcToLocal } from "@/lib/api/http";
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

/** A volunteer from GET /volunteers (no contact details). */
export interface DirectoryVolunteer {
  id: number;
  name: string;
  skills: string[];
  years: number | null;
  /** "City, State", or "" when not filled in */
  location: string;
}

interface DirectoryApi {
  user_id: number;
  full_name: string;
  skills: string[];
  years_experience: number | null;
  city: string | null;
  state: string | null;
}

/** Every active volunteer on Tandem, for NGO staff (coordinator Volunteers page). */
export async function getVolunteerDirectory(): Promise<DirectoryVolunteer[]> {
  let rows: DirectoryApi[];
  try {
    rows = await api<DirectoryApi[]>("/volunteers");
  } catch (e) {
    // A backend without this endpoint yet: the page still works with the volunteers who applied
    if (e instanceof ApiError && e.status === 404) return [];
    throw e;
  }
  return rows.map((r) => ({
    id: r.user_id,
    name: r.full_name,
    skills: r.skills,
    years: r.years_experience,
    location: [r.city, r.state].filter(Boolean).join(", "),
  }));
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
