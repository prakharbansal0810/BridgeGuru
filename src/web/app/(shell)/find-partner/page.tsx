"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { Ribbon, RibbonLegend } from "@/components/Ribbon";
import { api, type PublicHost } from "@/lib/api";
import { hue, LEVEL, money } from "@/lib/format";
import { useRegions } from "@/lib/session";
import { hasFittingSlot, localOffsetHours } from "@/lib/timezoneFit";

const REGION = "IN";
const LEVEL_KEYS = Object.keys(LEVEL);
const MODE_KEYS = ["online", "inperson"] as const;

function modeName(m: string): string {
  return m === "inperson" ? "in-person" : "online";
}

// Ported from src/frontend/screens/find-partner.html.
export default function FindPartnerPage() {
  const { regions } = useRegions();
  const [list, setList] = useState<PublicHost[] | null>(null);
  const [error, setError] = useState<unknown>(null);

  const [q, setQ] = useState("");
  const [standards, setStandards] = useState<string[]>([]);
  const [modes, setModes] = useState<string[]>([]);
  const [minPrice, setMinPrice] = useState("");
  const [maxPrice, setMaxPrice] = useState("");
  const [fitsScheduleOnly, setFitsScheduleOnly] = useState(false);
  // null until the browser tells us — see the matching comment in
  // find-instructor/page.tsx for why this can't be read during SSR.
  const [viewerOffset, setViewerOffset] = useState<number | null>(null);

  useEffect(() => {
    api.listHosts().then(setList, setError);
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setViewerOffset(localOffsetHours());
  }, []);

  function toggle(arr: string[], setArr: (v: string[]) => void, v: string) {
    setArr(arr.includes(v) ? arr.filter((x) => x !== v) : [...arr, v]);
  }

  function clearFilters() {
    setQ("");
    setStandards([]);
    setModes([]);
    setMinPrice("");
    setMaxPrice("");
    setFitsScheduleOnly(false);
  }

  const hasActiveFilters =
    q.trim() !== "" ||
    standards.length > 0 ||
    modes.length > 0 ||
    minPrice !== "" ||
    maxPrice !== "" ||
    fitsScheduleOnly;

  function fitsViewerSchedule(x: PublicHost): boolean {
    if (viewerOffset === null) return true;
    const providerOffset = regions[x.country]?.tz ?? 0;
    return hasFittingSlot(x.slots, providerOffset, viewerOffset);
  }

  const filtered = useMemo(() => {
    if (!list) return null;
    const needle = q.trim().toLowerCase();
    const min = minPrice === "" ? null : Number(minPrice);
    const max = maxPrice === "" ? null : Number(maxPrice);
    return list.filter((x) => {
      if (needle) {
        const haystack = `${x.name} ${x.city} ${x.bio}`.toLowerCase();
        if (!haystack.includes(needle)) return false;
      }
      if (standards.length > 0 && !standards.includes(x.standard)) return false;
      if (modes.length > 0 && !x.modes.some((m) => modes.includes(m))) return false;
      if (min !== null || max !== null) {
        const rate = x.rates.find((r) => r.region === REGION);
        const amt = rate ? rate.fee : null;
        if (amt === null) return false;
        if (min !== null && amt < min) return false;
        if (max !== null && amt > max) return false;
      }
      if (fitsScheduleOnly && !fitsViewerSchedule(x)) return false;
      return true;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- fitsViewerSchedule closes over regions/viewerOffset, both listed below
  }, [list, q, standards, modes, minPrice, maxPrice, fitsScheduleOnly, regions, viewerOffset]);

  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Directory</span>
        <h1>Find a partner</h1>
        {list && (
          <p className="sub">
            {filtered!.length} of {list.length} verified host{list.length !== 1 ? "s" : ""} shown. Fees shown for{" "}
            {regions[REGION]?.name ?? REGION}.
          </p>
        )}
      </div>
      <RibbonLegend />
      {list !== null && list.length > 0 && (
        <div className="panel" style={{ marginBottom: "var(--s4)" }}>
          <div className="panel-b">
            <label className="field" style={{ marginBottom: "var(--s3)" }}>
              <span className="lab">Search</span>
              <input
                type="search"
                placeholder="Name, city, or bio…"
                value={q}
                onChange={(e) => setQ(e.target.value)}
              />
            </label>
            <div className="grid g-3">
              <div>
                <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                  Level
                </span>
                {LEVEL_KEYS.map((l) => (
                  <label className="chk" key={l}>
                    <input
                      type="checkbox"
                      checked={standards.includes(l)}
                      onChange={() => toggle(standards, setStandards, l)}
                    />
                    {LEVEL[l]}
                  </label>
                ))}
              </div>
              <div>
                <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                  Mode
                </span>
                {MODE_KEYS.map((m) => (
                  <label className="chk" key={m}>
                    <input type="checkbox" checked={modes.includes(m)} onChange={() => toggle(modes, setModes, m)} />
                    {modeName(m)}
                  </label>
                ))}
              </div>
              <div>
                <span className="lab" style={{ display: "block", marginBottom: "var(--s2)" }}>
                  Price range ({regions[REGION]?.sym ?? REGION}/session)
                </span>
                <div className="row" style={{ gap: "var(--s2)" }}>
                  <input
                    type="number"
                    min={0}
                    placeholder="Min"
                    value={minPrice}
                    onChange={(e) => setMinPrice(e.target.value)}
                    style={{ width: 90 }}
                  />
                  <input
                    type="number"
                    min={0}
                    placeholder="Max"
                    value={maxPrice}
                    onChange={(e) => setMaxPrice(e.target.value)}
                    style={{ width: 90 }}
                  />
                </div>
              </div>
            </div>
            {viewerOffset !== null && (
              <label className="chk" style={{ marginTop: "var(--s3)" }}>
                <input
                  type="checkbox"
                  checked={fitsScheduleOnly}
                  onChange={(e) => setFitsScheduleOnly(e.target.checked)}
                />
                Only show hosts with a slot in my waking hours (based on your browser&rsquo;s timezone)
              </label>
            )}
            {hasActiveFilters && (
              <button className="btn btn-q btn-sm" style={{ marginTop: "var(--s3)" }} onClick={clearFilters}>
                Clear filters
              </button>
            )}
          </div>
        </div>
      )}
      {list === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : list.length === 0 ? (
        <div className="note">
          <h4>No hosts yet</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Try <Link href="/register/host">registering as a host</Link> and, once an admin approves it in{" "}
            <Link href="/admin">the admin queue</Link>, it will show here.
          </p>
        </div>
      ) : filtered!.length === 0 ? (
        <div className="note">
          <h4>No hosts match your filters</h4>
          <p className="small" style={{ marginTop: "var(--s2)" }}>
            Try widening your search or clearing all filters.
          </p>
          <button className="btn btn-q btn-sm" style={{ marginTop: "var(--s2)" }} onClick={clearFilters}>
            Clear filters
          </button>
        </div>
      ) : (
        <div className="grid g-2">
          {filtered!.map((x) => {
            const rate = x.rates.find((r) => r.region === REGION);
            const h = hue(x.name);
            return (
              <Link className="pcard" href={`/host-profile?id=${encodeURIComponent(x.userId)}`} key={x.userId}>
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
                      {x.city}, {regions[x.country]?.name ?? x.country} &middot; {x.modes.map(modeName).join(", ")}
                      {x.alsoInstructor && (
                        <>
                          {" "}
                          &middot; <span className="badge badge-a">Also an instructor</span>
                        </>
                      )}
                      {viewerOffset !== null && fitsViewerSchedule(x) && (
                        <>
                          {" "}
                          &middot; <span className="badge badge-g">Fits your schedule</span>
                        </>
                      )}
                    </div>
                  </div>
                </div>
                <div className="pc-bio">{x.bio}</div>
                <div className="pc-stats">{x.system || ""}</div>
                <div className="pc-foot">
                  <span className="pc-fit">{LEVEL[x.standard] || x.standard}</span>
                  <div className="pc-price">
                    {rate ? (
                      <>
                        <span className="amt">{money(regions, REGION, rate.fee)}</span>
                        <span className="unit">/session</span>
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
