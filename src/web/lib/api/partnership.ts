import { get, post } from "./client";
import type { BridgeCard, PartnershipPracticeState, PartnershipPracticeSummary, PartnershipView } from "./types";

export const partnershipApi = {
  partnership: () => get<{ partnership: PartnershipView | null }>("/partnership"),
  invitePartner: (identifier: string) => post<{ partnership: PartnershipView }>("/partnership/invite", { identifier }),
  respondToInvite: (id: string, accept: boolean) =>
    post<{ partnership: PartnershipView | null }>(`/partnership/${id}/respond`, { accept }),
  endPartnership: (id: string) => post<{ ok: true }>(`/partnership/${id}/end`, {}),
  setAgreement: (key: string, input: { myChoice?: number | null; agreedChoice?: number | null }) =>
    post<{ partnership: PartnershipView }>("/partnership/agreements", { key, ...input }),
  // async full-deal practice
  partnershipPractices: () => get<{ partnerName: string; practices: PartnershipPracticeSummary[] }>("/partnership/practice"),
  startPartnershipPractice: (targeted = false) => post<{ practice: PartnershipPracticeState }>("/partnership/practice", { targeted }),
  startCoopDefence: () => post<{ practice: PartnershipPracticeState }>("/partnership/practice/coop", {}),
  startCoopDeclarer: () => post<{ practice: PartnershipPracticeState }>("/partnership/practice/coop-declarer", {}),
  partnershipPractice: (id: string) => get<{ practice: PartnershipPracticeState }>(`/partnership/practice/${id}`),
  playPartnershipPractice: (id: string, hand: "declarer" | "dummy", card: BridgeCard) =>
    post<{ practice: PartnershipPracticeState }>(`/partnership/practice/${id}/play`, { hand, card }),
  coopPlayPartnershipPractice: (id: string, card: BridgeCard) =>
    post<{ practice: PartnershipPracticeState }>(`/partnership/practice/${id}/coop`, { card }),
};
