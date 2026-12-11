import { get, patch, post } from "./client";
import type { ChildAccount, CodeDelivery, PublicUser } from "./types";

export interface UpdateProfileInput {
  displayName?: string;
  email?: string;
  phone?: string;
}

export interface AdultSignupInput {
  displayName: string;
  email?: string;
  phone?: string;
  password: string;
  role: "learner" | "instructor" | "host" | "seeker";
  dob?: string;
}

export const identityApi = {
  signup: (input: AdultSignupInput) => post<{ user: PublicUser }>("/auth/signup", input).then((r) => r.user),
  login: (identifier: string, password: string) =>
    post<{ user: PublicUser }>("/auth/login", { identifier, password }).then((r) => r.user),
  logout: () => post<null>("/auth/logout"),
  me: () => get<{ user: PublicUser }>("/auth/me").then((r) => r.user),
  requestLoginCode: (identifier: string) => post<CodeDelivery>("/auth/login/request-code", { identifier }),
  verifyLoginCode: (identifier: string, code: string) =>
    post<{ user: PublicUser }>("/auth/login/verify-code", { identifier, code }).then((r) => r.user),
  forgotPassword: (identifier: string) => post<CodeDelivery>("/auth/password/forgot", { identifier }),
  resetPassword: (identifier: string, code: string, newPassword: string) =>
    post<null>("/auth/password/reset", { identifier, code, newPassword }),
  verify: (token: string) => get<{ verified: "email" | "phone" }>(`/auth/verify?token=${encodeURIComponent(token)}`),
  resendVerification: () => post<{ resent: ("email" | "phone")[] }>("/auth/verify/resend"),
  createChild: (name: string, relationship?: string) =>
    post<{ child: ChildAccount }>("/auth/children", { name, relationship }).then((r) => r.child),
  // Soft delete — see deactivateUser's own doc comment for why this
  // isn't a real prisma.user.delete. Reactivation is admin-only, not
  // self-service, so there's no matching `reactivateAccount` here.
  deactivateAccount: () => post<null>("/auth/deactivate"),
  updateProfile: (input: UpdateProfileInput) => patch<{ user: PublicUser }>("/auth/me", input).then((r) => r.user),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<null>("/auth/password/change", { currentPassword, newPassword }),
};
