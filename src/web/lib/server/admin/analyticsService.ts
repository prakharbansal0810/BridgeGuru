import "server-only";
// Read-only aggregation for the admin analytics dashboard
// (app/(shell)/admin/analytics/page.tsx). Every number here is computed
// live from existing tables at request time — no new tables, no
// scheduled rollup job. Fine at this project's scale (matches the same
// "compute, don't precompute" call made for occurrence calendars — see
// the Milestone 2 comment block in prisma/schema.prisma); revisit only if
// this page is ever slow enough to notice.
import { Role } from "@prisma/client";
import { prisma } from "../db";

export interface RevenueByMonth {
  /** "YYYY-MM" */
  month: string;
  gross: number;
  commission: number;
}

export interface AnalyticsSummary {
  usersByRole: Record<Role, number>;
  revenue: {
    grossTotal: number;
    commissionTotal: number;
    netTotal: number;
    /** Every calendar month that has at least one completed payment, oldest first. */
    byMonth: RevenueByMonth[];
  };
  bookings: {
    instructorActive: number;
    instructorCancelled: number;
    hostActive: number;
    hostCancelled: number;
  };
  applications: {
    pending: number;
    approved: number;
    rejected: number;
    /** approved / (approved + rejected); null if nothing has been decided yet (avoids a 0/0 "0%"). */
    approvalRate: number | null;
  };
  reports: {
    open: number;
    /** reviewed + dismissed. */
    resolved: number;
  };
}

const ALL_ROLES: Role[] = ["learner", "instructor", "host", "seeker", "admin"];

export async function getAnalyticsSummary(): Promise<AnalyticsSummary> {
  const [roleGroups, payments, instructorBookingGroups, hostBookingGroups, applicationGroups, reportGroups] =
    await Promise.all([
      prisma.roleGrant.groupBy({ by: ["role"], _count: { role: true } }),
      // Full rows (not a groupBy) — needed to bucket by calendar month,
      // which Prisma can't do at the query level for a jsonb-free schema
      // like this one. Fine at this project's data volume; revisit (a
      // date_trunc raw query) if the payments table ever gets large.
      prisma.payment.findMany({
        where: { status: "completed" },
        select: { amount: true, commissionAmount: true, netAmount: true, createdAt: true },
      }),
      prisma.booking.groupBy({ by: ["status"], _count: { status: true } }),
      prisma.hostBooking.groupBy({ by: ["status"], _count: { status: true } }),
      prisma.verificationApplication.groupBy({ by: ["status"], _count: { status: true } }),
      prisma.messageReport.groupBy({ by: ["status"], _count: { status: true } }),
    ]);

  const usersByRole = Object.fromEntries(ALL_ROLES.map((r) => [r, 0])) as Record<Role, number>;
  for (const g of roleGroups) usersByRole[g.role] = g._count.role;

  const grossTotal = payments.reduce((sum, p) => sum + p.amount, 0);
  const commissionTotal = payments.reduce((sum, p) => sum + (p.commissionAmount ?? 0), 0);
  const netTotal = payments.reduce((sum, p) => sum + (p.netAmount ?? 0), 0);

  const byMonthMap = new Map<string, { gross: number; commission: number }>();
  for (const p of payments) {
    const key = p.createdAt.toISOString().slice(0, 7); // "YYYY-MM"
    const bucket = byMonthMap.get(key) ?? { gross: 0, commission: 0 };
    bucket.gross += p.amount;
    bucket.commission += p.commissionAmount ?? 0;
    byMonthMap.set(key, bucket);
  }
  const byMonth = [...byMonthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, v]) => ({ month, ...v }));

  const countOf = (groups: { status: string; _count: { status: number } }[], status: string): number =>
    groups.find((g) => g.status === status)?._count.status ?? 0;

  const approved = countOf(applicationGroups, "approved");
  const rejected = countOf(applicationGroups, "rejected");
  const decided = approved + rejected;

  return {
    usersByRole,
    revenue: { grossTotal, commissionTotal, netTotal, byMonth },
    bookings: {
      instructorActive: countOf(instructorBookingGroups, "active"),
      instructorCancelled: countOf(instructorBookingGroups, "cancelled"),
      hostActive: countOf(hostBookingGroups, "active"),
      hostCancelled: countOf(hostBookingGroups, "cancelled"),
    },
    applications: {
      pending: countOf(applicationGroups, "pending"),
      approved,
      rejected,
      approvalRate: decided === 0 ? null : approved / decided,
    },
    reports: {
      open: countOf(reportGroups, "open"),
      resolved: countOf(reportGroups, "reviewed") + countOf(reportGroups, "dismissed"),
    },
  };
}
