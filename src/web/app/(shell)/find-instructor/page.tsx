"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Ribbon, RibbonLegend } from "@/components/Ribbon";
import { api, type PublicInstructor } from "@/lib/api";
import { hue, LEVEL, money } from "@/lib/format";
import { useRegions } from "@/lib/session";

const REGION = "IN";

function modeName(m: string): string {
  return m === "inperson" ? "in-person" : "online";
}

// Ported from src/frontend/screens/find-instructor.html.
export default function FindInstructorPage() {
  const { regions } = useRegions();
  const [list, setList] = useState<PublicInstructor[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    api.listInstructors().then(setList, setError);
  }, []);

  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Directory</span>
        <h1>Find an instructor</h1>
        {list && (
          <p className="sub">
            {list.length} verified instructor{list.length !== 1 ? "s" : ""}. Rates shown for{" "}
            {regions[REGION]?.name ?? REGION}.
          </p>
        )}
      </div>
      <RibbonLegend />
      {list === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : list.length === 0 ? (
        <div className="note">
          <h4>No instructors yet</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Applications are still pending review, or none have been submitted yet. Try{" "}
            <Link href="/register/instructor">registering as an instructor</Link> and, once an admin approves it in{" "}
            <Link href="/admin">the admin queue</Link>, it will show here.
          </p>
        </div>
      ) : (
        <div className="grid g-2">
          {list.map((x) => {
            const rate = x.rates.find((r) => r.region === REGION);
            const amt = rate ? rate.one || rate.grp : null;
            const h = hue(x.name);
            return (
              <Link className="pcard" href={`/instructor-profile?id=${encodeURIComponent(x.userId)}`} key={x.userId}>
                <div className="pc-top">
                  <div className="avatar" style={{ background: `hsl(${h},58%,88%)`, color: `hsl(${h},60%,28%)` }}>
                    {(x.name || "?").slice(0, 2).toUpperCase()}
                  </div>
                  <div className="pc-id">
                    <div className="nrow">
                      <h3>{x.name}</h3>
                      <Ribbon verificationStatus={x.verificationStatus} credential={x.credential} />
                    </div>
                    <div className="where">
                      {x.city}, {regions[x.country]?.name ?? x.country} &middot; {x.languages} &middot;{" "}
                      {x.modes.map(modeName).join(", ")}
                    </div>
                  </div>
                </div>
                <div className="pc-bio">{x.bio}</div>
                <div className="pc-stats">
                  {x.taught ? (
                    <>
                      <b>{x.taught}</b> taught &middot; <b>{x.finished}</b> finished &middot; <b>{x.playing}</b> still
                      playing
                    </>
                  ) : (
                    "No teaching record here yet"
                  )}
                </div>
                <div className="pc-foot">
                  <span className="pc-fit">{x.levels.map((l) => LEVEL[l] || l).join(", ")}</span>
                  <div className="pc-price">
                    {amt ? (
                      <>
                        <span className="amt">{money(regions, REGION, amt)}</span>
                        <span className="unit">/hr</span>
                      </>
                    ) : (
                      <span className="cta">Not offered in {REGION}</span>
                    )}
                  </div>
                </div>
              </Link>
            );
          })}
        </div>
      )}
    </>
  );
}
