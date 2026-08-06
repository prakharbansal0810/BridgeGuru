import { get, post } from "./client";
import type { InstructorDraft, HostDraft } from "./drafts";
import type { ApplicantStatus, PublicHost, PublicInstructor, Region } from "./types";

export const marketplaceApi = {
  listRegions: () => get<{ regions: Region[] }>("/regions").then((r) => r.regions),

  listInstructors: () => get<{ instructors: PublicInstructor[] }>("/instructors").then((r) => r.instructors),
  getInstructor: (userId: string) =>
    get<{ instructor: PublicInstructor }>(`/instructors/${userId}`).then((r) => r.instructor),
  applyAsInstructor: (draft: InstructorDraft & { evidence: string }) =>
    post<{ application: { id: string; status: string } }>("/instructors/apply", draft),
  myInstructorStatus: () =>
    get<{ status: ApplicantStatus }>("/instructors/me/status").then((r) => r.status),

  listHosts: () => get<{ hosts: PublicHost[] }>("/hosts").then((r) => r.hosts),
  getHost: (userId: string) => get<{ host: PublicHost }>(`/hosts/${userId}`).then((r) => r.host),
  applyAsHost: (draft: HostDraft & { evidence: string }) =>
    post<{ application: { id: string; status: string } }>("/hosts/apply", draft),
  myHostStatus: () => get<{ status: ApplicantStatus }>("/hosts/me/status").then((r) => r.status),
};
