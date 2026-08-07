// Mirrors InstructorDraft/HostDraft in lib/server/marketplace/
// {instructorService,hostService}.ts — the shape of an application draft as
// submitted by the applicant, stored verbatim as jsonb until an admin
// approves it into a real profile.

export interface InstructorDraft {
  city: string;
  country: string;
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
  modes: string[]; // "inperson" | "online"
  offlineLocations?: string[];
  accomplishments?: string[];
}

export interface HostDraft {
  city: string;
  country: string;
  timezone: string;
  credential: string;
  bio: string;
  standard: string;
  system: string;
  modes: string[];
  accomplishments?: string[];
  scheduleFrom: string;
  scheduleTo: string;
  holidays?: unknown[];
  slots: unknown[];
  rates: unknown[];
}
