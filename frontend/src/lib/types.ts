export type Role = "volunteer" | "ngo_admin";

export type Category =
  | "Food distribution"
  | "Education"
  | "Environment"
  | "Fundraising"
  | "Disaster assistance"
  | "Health"
  | "Community outreach";

export type Language = "English" | "Bahasa Malaysia" | "Mandarin" | "Tamil";

/** The volunteer's relationship to an opportunity. "none" = not applied yet. */
export type ApplicationStatus = "none" | "pending" | "approved" | "registered" | "waitlisted";

export interface Volunteer {
  id: string;
  fullName: string;
  firstName: string;
  initials: string;
  email: string;
  roleLabel: string;
}

/** One date of a project, with the signed-in volunteer's registration for that date. */
export interface OpportunitySession {
  id: number;
  start: string;
  end: string;
  capacity: number | null;
  registered: number;
  waitlisted: number;
  myStatus: "registered" | "waitlisted" | null;
}

export interface Opportunity {
  id: string;
  title: string;
  organisation: string;
  organisationInitials: string;
  category: Category;
  /** Local (Malaysia) time, "YYYY-MM-DDTHH:mm" */
  start: string;
  end: string;
  area: string;
  state: string;
  address: string;
  /** null when the volunteer or the project has no saved location */
  distanceKm: number | null;
  /** The event that Register / Cancel act on (the next upcoming one), if the project has one */
  eventId?: number | null;
  /** Every upcoming date of the project, soonest first (only loaded on the detail page) */
  sessions?: OpportunitySession[];
  skills: string[];
  volunteersNeeded: number;
  /** Registered volunteers, not counting the signed-in volunteer */
  volunteersRegisteredOthers: number;
  /** AI match score for the signed-in volunteer, if the AI suggested it */
  matchPercent?: number;
  matchReasons?: string[];
  summary: string;
  tasks: string[];
  preferredAvailability: string;
  /** Empty = any language is fine */
  languages: string[];
  experience: string;
  /** Project language and extra requirements (only loaded on the detail page) */
  languageText?: string;
  additionalRequirements?: string;
  /** The organisation's logo, if it has one (only loaded on the detail page) */
  organisationLogoUrl?: string | null;
}

export interface Application {
  opportunityId: string;
  status: Exclude<ApplicationStatus, "none">;
}

export interface VolunteerStats {
  totalHours: number;
  hoursThisMonth: number;
  projectsCompleted: number;
  upcomingThisWeek: number;
  skillsContributed: number;
  skillsPreview: string;
  certificates: number;
  certificatesReady: number;
}

export interface ContributionRecord {
  id: string;
  activity: string;
  date: string;
  hours: number;
  role: string;
}

export interface MonthlyHours {
  month: string;
  hours: number;
}

export interface Certificate {
  id: string;
  code: string;
  title: string;
  issuedOn: string;
}

export interface PastActivity {
  id: string;
  title: string;
  date: string;
  area: string;
  hours: number;
  role: string;
  /** The volunteer attended and has not rated this activity yet */
  needsFeedback: boolean;
}

export type DayPart = "Morning" | "Afternoon" | "Evening";
export type Weekday = "Mon" | "Tue" | "Wed" | "Thu" | "Fri" | "Sat" | "Sun";
/** An availability cell, e.g. "Sat-Morning" */
export type AvailabilitySlot = `${Weekday}-${DayPart}`;

export interface VolunteerProfile {
  fullName: string;
  email: string;
  phone: string;
  photoName: string;
  skills: string[];
  qualifications: string;
  languages: string[];
  interests: string[];
  availability: AvailabilitySlot[];
  frequency: string;
  preferredTime: string;
  state: string;
  area: string;
  maxDistanceKm: number;
  experience: string;
}

/** The pick-lists shown on the profile form (chips and dropdowns). */
export interface ProfileOptions {
  skills: string[];
  languages: string[];
  interests: string[];
  frequencies: string[];
  preferredTimes: string[];
  states: string[];
  distancesKm: number[];
}
