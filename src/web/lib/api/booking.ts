import type { CheckoutHandoff } from "../checkout";
import { get, post } from "./client";
import type {
  BookingRecord,
  HostBookingRecord,
  HostOccurrence,
  InstructorOccurrence,
  LearnerOccurrence,
  RenewalIntent,
  SessionConfidenceChange,
  SessionFeedback,
  SessionPace,
  SeekerHostBookingSummary,
} from "./types";

export interface CreateInstructorBookingInput {
  slotIndices: number[];
  termMonths: number;
  paymentMethod: string;
  autoRenew?: boolean;
  region: string;
  startDate?: string; // "YYYY-MM-DD"; defaults to today
  amount: number; // learner-confirmed charge — see bookingService.ts's CreateBookingInput
}

export interface CreateHostBookingInput {
  slotIndex: number;
  totalSessions: number;
  paymentMethod: string;
  region: string;
  startDate?: string;
  amount: number;
}

export const bookingApi = {
  // Returns the checkout handoff alongside the booking. Its ABSENCE means
  // the booking is already active (mock provider / out-of-scope currency);
  // its presence means the booking is pending_payment and the caller must
  // take the payer through Checkout — see lib/checkout.ts and ADR-003.
  bookInstructor: (instructorId: string, input: CreateInstructorBookingInput) =>
    post<{ booking: BookingRecord; checkout?: CheckoutHandoff }>(
      `/instructors/${instructorId}/bookings`,
      input
    ),
  instructorOccurrences: () =>
    get<{ occurrences: InstructorOccurrence[] }>("/instructors/me/occurrences").then((r) => r.occurrences),
  learnerSessions: () => get<{ sessions: LearnerOccurrence[] }>("/learners/me/sessions").then((r) => r.sessions),
  submitSessionFeedback: (
    bookingId: string,
    slotIndex: number,
    date: string,
    input: {
      rating: number;
      confidenceChange: SessionConfidenceChange;
      pace: SessionPace;
      renewalIntent: RenewalIntent;
      note: string;
    },
  ) => post<SessionFeedback>(
    `/learners/me/sessions/${bookingId}/${slotIndex}/${date}/feedback`,
    input,
  ),
  markAttendance: (bookingId: string, slotIndex: number, date: string, present: boolean) =>
    post<null>("/instructors/me/attendance", { bookingId, slotIndex, date, present }),
  cancelInstructorBooking: (bookingId: string) => post<null>(`/learners/me/bookings/${bookingId}/cancel`),

  bookHost: (hostId: string, input: CreateHostBookingInput) =>
    post<{ booking: HostBookingRecord; checkout?: CheckoutHandoff }>(`/hosts/${hostId}/bookings`, input),
  hostOccurrences: () => get<{ occurrences: HostOccurrence[] }>("/hosts/me/occurrences").then((r) => r.occurrences),
  seekerBookings: () =>
    get<{ bookings: SeekerHostBookingSummary[] }>("/seekers/me/bookings").then((r) => r.bookings),
  cancelHostBooking: (bookingId: string) => post<null>(`/seekers/me/bookings/${bookingId}/cancel`),
};
