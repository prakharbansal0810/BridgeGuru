import { get, patch, post } from "./client";
import type { AdminUser, AnalyticsSummary, MessageReport, Region, ReportStatus, VerificationApplication } from "./types";

export interface CreateRegionInput {
  code: string;
  name: string;
  sym: string;
  tz: number;
  providerFee: number;
  seekerFee: number;
}

export const adminApi = {
  pendingApplications: () =>
    get<{ applications: VerificationApplication[] }>("/admin/verifications").then((r) => r.applications),
  approveApplication: (id: string) =>
    post<{ application: VerificationApplication }>(`/admin/verifications/${id}/approve`).then((r) => r.application),
  rejectApplication: (id: string, reason: string) =>
    post<{ application: VerificationApplication }>(`/admin/verifications/${id}/reject`, { reason }).then(
      (r) => r.application
    ),
  adminListRegions: () => get<{ regions: Region[] }>("/admin/regions").then((r) => r.regions),
  createRegion: (input: CreateRegionInput) => post<{ region: Region }>("/admin/regions", input).then((r) => r.region),
  updateFees: (code: string, providerFee: number, seekerFee: number) =>
    patch<null>(`/admin/regions/${code}/fees`, { providerFee, seekerFee }),
  listUsers: (query?: string) =>
    get<{ users: AdminUser[] }>(`/admin/users${query ? `?q=${encodeURIComponent(query)}` : ""}`).then(
      (r) => r.users
    ),
  setUserStatus: (id: string, status: "active" | "suspended" | "deactivated") =>
    patch<null>(`/admin/users/${id}`, { status }),
  /** Vouch for an account's contact channel without an email round-trip — see ADR-004. */
  markUserVerified: (id: string) => patch<null>(`/admin/users/${id}`, { verified: true }),
  /** Turn the LLM content-polish tools on/off for one instructor — see ADR-020. */
  setInstructorAiAccess: (id: string, enabled: boolean) => patch<null>(`/admin/users/${id}`, { aiContentEnabled: enabled }),
  listReports: (status: ReportStatus = "open") =>
    get<{ reports: MessageReport[] }>(`/admin/reports?status=${status}`).then((r) => r.reports),
  resolveReport: (id: string, status: "reviewed" | "dismissed") =>
    post<{ report: MessageReport }>(`/admin/reports/${id}/resolve`, { status }).then((r) => r.report),
  analytics: () => get<{ analytics: AnalyticsSummary }>("/admin/analytics").then((r) => r.analytics),
};
