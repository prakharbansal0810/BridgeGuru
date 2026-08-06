import { get, post } from "./client";
import type {
  BookingRecord,
  HostBookingRecord,
  HostOccurrence,
  InstructorOccurrence,
  LearnerOccurrence,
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
  bookInstructor: (instructorId: string, input: CreateInstructorBookingInput) =>
    post<{ booking: BookingRecord }>(`/instructors/${instructorId}/bookings`, input).then((r) => r.booking),
  instructorOccurrences: () =>
    get<{ occurrences: InstructorOccurrence[] }>("/instructors/me/occurrences").then((r) => r.occurrences),
  learnerSessions: () => get<{ sessions: LearnerOccurrence[] }>("/learners/me/sessions").then((r) => r.sessions),
  markAttendance: (bookingId: string, slotIndex: number, date: string, present: boolean) =>
    post<null>("/instructors/me/attendance", { bookingId, slotIndex, date, present }),
  cancelInstructorBooking: (bookingId: string) => post<null>(`/learners/me/bookings/${bookingId}/cancel`),

  bookHost: (hostId: string, input: CreateHostBookingInput) =>
    post<{ booking: HostBookingRecord }>(`/hosts/${hostId}/bookings`, input).then((r) => r.booking),
  hostOccurrences: () => get<{ occurrences: HostOccurrence[] }>("/hosts/me/occurrences").then((r) => r.occurrences),
  seekerBookings: () =>
    get<{ bookings: SeekerHostBookingSummary[] }>("/seekers/me/bookings").then((r) => r.bookings),
  cancelHostBooking: (bookingId: string) => post<null>(`/seekers/me/bookings/${bookingId}/cancel`),
};
