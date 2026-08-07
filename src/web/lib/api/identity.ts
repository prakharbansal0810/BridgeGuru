import { del, get, patch, post } from "./client";
import type { ChildAccount, PublicUser } from "./types";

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
  requestLoginCode: (identifier: string) => post<null>("/auth/login/request-code", { identifier }),
  verifyLoginCode: (identifier: string, code: string) =>
    post<{ user: PublicUser }>("/auth/login/verify-code", { identifier, code }).then((r) => r.user),
  forgotPassword: (identifier: string) => post<null>("/auth/password/forgot", { identifier }),
  resetPassword: (identifier: string, code: string, newPassword: string) =>
    post<null>("/auth/password/reset", { identifier, code, newPassword }),
  verify: (token: string) => get<{ verified: "email" | "phone" }>(`/auth/verify?token=${encodeURIComponent(token)}`),
  resendVerification: () => post<{ resent: ("email" | "phone")[] }>("/auth/verify/resend"),
  createChild: (name: string, relationship?: string) =>
    post<{ child: ChildAccount }>("/auth/children", { name, relationship }).then((r) => r.child),
  deleteAccount: () => del<null>("/auth/me"),
  updateProfile: (input: UpdateProfileInput) => patch<{ user: PublicUser }>("/auth/me", input).then((r) => r.user),
  changePassword: (currentPassword: string, newPassword: string) =>
    post<null>("/auth/password/change", { currentPassword, newPassword }),
};
