"use client";

import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type EarningsSummary } from "@/lib/api";
import { fmtDate, money } from "@/lib/format";
import { useRegions } from "@/lib/session";

// Ported from src/frontend/screens/instructor-earnings.html.
export default function InstructorEarningsPage() {
  const { regions } = useRegions();
  const [earnings, setEarnings] = useState<EarningsSummary | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.instructorEarnings().then(setEarnings, setError);
  }, []);

  if (error) return <ErrorPanel error={error} />;
  if (!earnings) return <p className="small dim">Loading&hellip;</p>;

  const displayRegion = earnings.payments[0]?.region ?? "IN";
  const moneyOrDash = (n: number) => (n ? money(regions, displayRegion, n) : "—");

  return (
    <>
      <div className="phead">
        <span className="lab">Earnings &amp; payouts</span>
        <h1>What you&rsquo;ve earned, and from what</h1>
        <p className="sub">
          BridgeGuru takes 10% of what a learner pays per class. <b>No real payment gateway is connected yet</b> —
          every figure below is real bookkeeping over simulated payments, not money that has actually moved, and
          there is no payout/bank-transfer step built yet either.
        </p>
      </div>
      <div className="row" style={{ marginBottom: "var(--s5)", flexWrap: "wrap", gap: "var(--s4)" }}>
        <div className="metric">
          <span className="v">{moneyOrDash(earnings.grossTotal)}</span>
          <span className="k lab">gross, all time</span>
        </div>
        <div className="metric">
          <span className="v">{moneyOrDash(earnings.commissionTotal)}</span>
          <span className="k lab">BridgeGuru commission (10%)</span>
        </div>
        <div className="metric">
          <span className="v">{moneyOrDash(earnings.netTotal)}</span>
          <span className="k lab">your net</span>
        </div>
      </div>
      {earnings.payments.length === 0 ? (
        <p className="small dim">No classes paid for yet — once a learner books and pays, it shows up here.</p>
      ) : (
        <div className="tablewrap">
          <table>
            <thead>
              <tr>
                <th>Date</th>
                <th>Learner</th>
                <th>Gross</th>
                <th>Commission</th>
                <th>Net</th>
              </tr>
            </thead>
            <tbody>
              {earnings.payments.map((p) => (
                <tr key={p.id}>
                  <td>{fmtDate(p.createdAt)}</td>
                  <td>{p.payerName}</td>
                  <td className="n">{money(regions, p.region, p.amount)}</td>
                  <td className="n">{money(regions, p.region, p.commissionAmount)}</td>
                  <td className="n">{money(regions, p.region, p.netAmount)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
