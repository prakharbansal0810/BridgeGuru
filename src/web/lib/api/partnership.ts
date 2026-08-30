import { get, post } from "./client";
import type { PartnershipView } from "./types";

export const partnershipApi = {
  partnership: () => get<{ partnership: PartnershipView | null }>("/partnership"),
  invitePartner: (identifier: string) => post<{ partnership: PartnershipView }>("/partnership/invite", { identifier }),
  respondToInvite: (id: string, accept: boolean) =>
    post<{ partnership: PartnershipView | null }>(`/partnership/${id}/respond`, { accept }),
  endPartnership: (id: string) => post<{ ok: true }>(`/partnership/${id}/end`, {}),
  setAgreement: (key: string, input: { myChoice?: number | null; agreedChoice?: number | null }) =>
    post<{ partnership: PartnershipView }>("/partnership/agreements", { key, ...input }),
};
