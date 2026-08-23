"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type AnalyticsSummary } from "@/lib/api";
import { money } from "@/lib/format";
import { useRegions, useSession } from "@/lib/session";
import { BRAND_NAME } from "@/lib/brand";

const REGION = "IN"; // aggregate totals shown in one currency — same IN-first scoping as the Razorpay integration (see lib/server/payments/paymentProvider.ts)

const ROLE_LABELS: Record<string, string> = {
  learner: "Learners",
  instructor: "Instructors",
  host: "Partner hosts",
  seeker: "Partner seekers",
  admin: "Admins",
};

function monthLabel(month: string): string {
  const [y, m] = month.split("-").map(Number);
  return new Date(y ?? 2026, (m ?? 1) - 1, 1).toLocaleDateString("en-US", { month: "short", year: "numeric" });
}

function percent(value:number|null):string{return value===null?"—":`${Math.round(value*100)}%`;}

export default function AdminAnalyticsPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const { regions } = useRegions();
  const isAdmin = hasRole("admin");
  const [analytics, setAnalytics] = useState<AnalyticsSummary | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!sessionLoading && !isAdmin) router.replace("/auth");
  }, [sessionLoading, isAdmin, router]);

  useEffect(() => {
    if (isAdmin) api.analytics().then(setAnalytics, setError);
  }, [isAdmin]);

  if (!isAdmin) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Admin</span>
        <h1>Analytics</h1>
        <p className="sub">A live snapshot — every number below is computed from current data, not a stored report.</p>
      </div>
      {analytics === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : (
        <>
          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Users by role
          </span>
          <div className="grid g-4" style={{ marginBottom: "var(--s5)" }}>
            {Object.entries(analytics.usersByRole).map(([role, count]) => (
              <div className="panel" key={role}>
                <div className="panel-b">
                  <div className="metric">
                    <span className="v">{count}</span>
                    <span className="k lab">{ROLE_LABELS[role] ?? role}</span>
                  </div>
                </div>
              </div>
            ))}
          </div>

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            MVP learning loop
          </span>
          <div className="grid g-3" style={{ marginBottom: "var(--s5)" }}>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.placementCompletionRate)}</span><span className="k lab">Placement completion</span><small>{analytics.learningLoop.placementCompleted}/{analytics.learningLoop.placementStarted} attempts</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.lessonAdoptionRate)}</span><span className="k lab">Draft adoption</span><small>{analytics.learningLoop.lessonDraftsUsedOrLightlyAdapted}/{analytics.learningLoop.lessonOutcomesRecorded} recorded outcomes</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.practiceCompletionRate)}</span><span className="k lab">Practice completion</span><small>{analytics.learningLoop.practiceCompleted}/{analytics.learningLoop.practiceAssigned} assigned deals</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.practiceReviewRate)}</span><span className="k lab">Instructor review coverage</span><small>{analytics.learningLoop.practiceReviewed}/{analytics.learningLoop.practiceCompleted} completed deals</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{analytics.learningLoop.practiceFollowUps}</span><span className="k lab">Follow-ups requested</span><small>Open instructor interpretation</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{analytics.learningLoop.foundationChecksCompleted}</span><span className="k lab">Foundation checks</span><small>{analytics.learningLoop.lessonDrafts} lesson drafts created</small></div></div></div>
          </div>

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Post-session pilot signals
          </span>
          <div className="grid g-4" style={{ marginBottom: "var(--s5)" }}>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{analytics.learningLoop.averageSessionRating===null?"—":analytics.learningLoop.averageSessionRating.toFixed(1)}</span><span className="k lab">Average rating</span><small>{analytics.learningLoop.sessionFeedbackSubmitted} submitted</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.confidenceImprovementRate)}</span><span className="k lab">Confidence improved</span><small>{analytics.learningLoop.confidenceImproved}/{analytics.learningLoop.sessionFeedbackSubmitted} responses</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.paceFitRate)}</span><span className="k lab">Pace fit</span><small>{analytics.learningLoop.paceAboutRight}/{analytics.learningLoop.sessionFeedbackSubmitted} about right</small></div></div></div>
            <div className="panel"><div className="panel-b"><div className="metric"><span className="v">{percent(analytics.learningLoop.renewalInterestRate)}</span><span className="k lab">Renewal interest</span><small>{analytics.learningLoop.renewalInterested}/{analytics.learningLoop.sessionFeedbackSubmitted} likely or maybe</small></div></div></div>
          </div>

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Revenue ({REGION})
          </span>
          <div className="grid g-3" style={{ marginBottom: "var(--s5)" }}>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{money(regions, REGION, analytics.revenue.grossTotal)}</span>
                  <span className="k lab">Gross</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{money(regions, REGION, analytics.revenue.commissionTotal)}</span>
                  <span className="k lab">Commission ({BRAND_NAME})</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{money(regions, REGION, analytics.revenue.netTotal)}</span>
                  <span className="k lab">Net to instructors/hosts</span>
                </div>
              </div>
            </div>
          </div>

          {analytics.revenue.byMonth.length > 0 && (
            <div className="panel" style={{ marginBottom: "var(--s5)" }}>
              <div className="panel-b">
                <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                  Revenue by month
                </span>
                <table>
                  <thead>
                    <tr>
                      <th>Month</th>
                      <th className="n">Gross</th>
                      <th className="n">Commission</th>
                    </tr>
                  </thead>
                  <tbody>
                    {analytics.revenue.byMonth.map((row) => (
                      <tr key={row.month}>
                        <td>{monthLabel(row.month)}</td>
                        <td className="n">{money(regions, REGION, row.gross)}</td>
                        <td className="n">{money(regions, REGION, row.commission)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Bookings
          </span>
          <div className="grid g-4" style={{ marginBottom: "var(--s5)" }}>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.bookings.instructorActive}</span>
                  <span className="k lab">Instructor · active</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.bookings.instructorCancelled}</span>
                  <span className="k lab">Instructor · cancelled</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.bookings.hostActive}</span>
                  <span className="k lab">Host · active</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.bookings.hostCancelled}</span>
                  <span className="k lab">Host · cancelled</span>
                </div>
              </div>
            </div>
          </div>

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Applications
          </span>
          <div className="grid g-4" style={{ marginBottom: "var(--s5)" }}>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.applications.pending}</span>
                  <span className="k lab">Pending</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.applications.approved}</span>
                  <span className="k lab">Approved</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.applications.rejected}</span>
                  <span className="k lab">Rejected</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">
                    {analytics.applications.approvalRate === null
                      ? "—"
                      : `${Math.round(analytics.applications.approvalRate * 100)}%`}
                  </span>
                  <span className="k lab">Approval rate</span>
                </div>
              </div>
            </div>
          </div>

          <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
            Reports
          </span>
          <div className="grid g-2">
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.reports.open}</span>
                  <span className="k lab">Open</span>
                </div>
              </div>
            </div>
            <div className="panel">
              <div className="panel-b">
                <div className="metric">
                  <span className="v">{analytics.reports.resolved}</span>
                  <span className="k lab">Resolved</span>
                </div>
              </div>
            </div>
          </div>
        </>
      )}
    </>
  );
}
