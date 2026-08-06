// Mirrors InstructorDraft/HostDraft in src/backend/src/modules/marketplace/
// {instructorService,hostService}.ts — the shape of an application draft as
// submitted by the applicant, stored verbatim as jsonb until an admin
// approves it into a real profile.

export interface InstructorDraft {
  city: string;
  timezone: string;
  languages: string;
  credential: string;
  bio: string;
  levels: string[];
  alsoPartner?: boolean;
  years?: number;
  scheduleFrom: string; // ISO date
  scheduleTo: string;
  holidays?: unknown[];
  slots: unknown[];
  rates: unknown[];
}

export interface HostDraft {
  city: string;
  timezone: string;
  credential: string;
  bio: string;
  standard: string;
  system: string;
  modes: string[];
  scheduleFrom: string;
  scheduleTo: string;
  holidays?: unknown[];
  slots: unknown[];
  rates: unknown[];
}
