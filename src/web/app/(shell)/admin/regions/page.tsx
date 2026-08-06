"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type Region } from "@/lib/api";
import { useSession } from "@/lib/session";

// Ported from src/frontend/screens/admin-regions.html.
export default function AdminRegionsPage() {
  const router = useRouter();
  const { hasRole, loading: sessionLoading } = useSession();
  const isAdmin = hasRole("admin");
  const [regions, setRegions] = useState<Region[] | null>(null);
  const [error, setError] = useState<unknown>(null);
  const [rowErrors, setRowErrors] = useState<Record<string, string>>({});
  const [rowSaved, setRowSaved] = useState<Record<string, boolean>>({});
  const [fees, setFees] = useState<Record<string, { provider: number; seeker: number }>>({});

  const load = useCallback(() => {
    api.adminListRegions().then((list) => {
      setRegions(list);
      const initial: Record<string, { provider: number; seeker: number }> = {};
      for (const r of list) {
        initial[r.code] = {
          provider: r.fees.find((f) => f.feeType === "provider")?.amount ?? 0,
          seeker: r.fees.find((f) => f.feeType === "seeker")?.amount ?? 0,
        };
      }
      setFees(initial);
    }, setError);
  }, []);

  useEffect(() => {
    if (!sessionLoading && !isAdmin) router.replace("/auth");
  }, [sessionLoading, isAdmin, router]);

  useEffect(() => {
    if (isAdmin) load();
  }, [isAdmin, load]);

  async function saveFees(code: string) {
    setRowErrors((m) => ({ ...m, [code]: "" }));
    setRowSaved((m) => ({ ...m, [code]: false }));
    try {
      await api.updateFees(code, fees[code].provider, fees[code].seeker);
      setRowSaved((m) => ({ ...m, [code]: true }));
    } catch (err) {
      setRowErrors((m) => ({ ...m, [code]: err instanceof Error ? err.message : "Something went wrong." }));
    }
  }

  // Add-region form
  const [code, setCode] = useState("");
  const [name, setName] = useState("");
  const [sym, setSym] = useState("");
  const [tz, setTz] = useState(0);
  const [providerFee, setProviderFee] = useState(500);
  const [seekerFee, setSeekerFee] = useState(250);
  const [addError, setAddError] = useState<string | null>(null);
  const [addBusy, setAddBusy] = useState(false);

  async function addRegion() {
    setAddError(null);
    setAddBusy(true);
    try {
      await api.createRegion({ code: code.trim(), name: name.trim(), sym: sym.trim(), tz, providerFee, seekerFee });
      setCode("");
      setName("");
      setSym("");
      setTz(0);
      setProviderFee(500);
      setSeekerFee(250);
      load();
    } catch (err) {
      setAddError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setAddBusy(false);
    }
  }

  if (!isAdmin) return null;
  if (error) return <ErrorPanel error={error} />;

  return (
    <>
      <div className="phead">
        <span className="lab">Admin</span>
        <h1>Countries &amp; regions</h1>
      </div>
      {regions === null ? (
        <p className="small dim">Loading&hellip;</p>
      ) : (
        <div className="grid g-side">
          <div className="stack">
            {regions.map((r) => (
              <div className="panel" style={{ marginBottom: "var(--s3)" }} key={r.code}>
                <div className="panel-b">
                  <div className="row" style={{ justifyContent: "space-between" }}>
                    <b>
                      {r.name} ({r.code})
                    </b>
                    <span className="small dim">
                      UTC{r.tz >= 0 ? "+" : ""}
                      {r.tz}
                    </span>
                  </div>
                  <div className="row" style={{ gap: "var(--s3)", marginTop: "var(--s2)", flexWrap: "wrap" }}>
                    <label className="field" style={{ maxWidth: 160 }}>
                      <span className="lab">Provider fee</span>
                      <input
                        type="number"
                        value={fees[r.code]?.provider ?? 0}
                        onChange={(e) =>
                          setFees((f) => ({ ...f, [r.code]: { ...f[r.code], provider: +e.target.value } }))
                        }
                      />
                    </label>
                    <label className="field" style={{ maxWidth: 160 }}>
                      <span className="lab">Seeker fee</span>
                      <input
                        type="number"
                        value={fees[r.code]?.seeker ?? 0}
                        onChange={(e) => setFees((f) => ({ ...f, [r.code]: { ...f[r.code], seeker: +e.target.value } }))}
                      />
                    </label>
                    <button className="btn btn-q btn-sm" style={{ alignSelf: "flex-end" }} onClick={() => saveFees(r.code)}>
                      Save fees
                    </button>
                  </div>
                  <div style={{ marginTop: 8 }}>
                    {rowErrors[r.code] && (
                      <p className="small" style={{ color: "var(--warn)" }}>
                        {rowErrors[r.code]}
                      </p>
                    )}
                    {rowSaved[r.code] && (
                      <p className="small" style={{ color: "var(--good)" }}>
                        Saved.
                      </p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
          <div className="stack">
            <div className="panel">
              <div className="panel-b">
                <span className="lab">Add a region</span>
                {addError && (
                  <p className="small" style={{ color: "var(--warn)", marginBottom: "var(--s3)" }}>
                    {addError}
                  </p>
                )}
                <label className="field">
                  <span className="lab">Code (e.g. FR)</span>
                  <input maxLength={3} value={code} onChange={(e) => setCode(e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">Name</span>
                  <input value={name} onChange={(e) => setName(e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">Currency symbol</span>
                  <input value={sym} onChange={(e) => setSym(e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">UTC offset (hours)</span>
                  <input type="number" step={0.5} value={tz} onChange={(e) => setTz(+e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">Provider annual fee</span>
                  <input type="number" value={providerFee} onChange={(e) => setProviderFee(+e.target.value)} />
                </label>
                <label className="field">
                  <span className="lab">Seeker annual fee</span>
                  <input type="number" value={seekerFee} onChange={(e) => setSeekerFee(+e.target.value)} />
                </label>
                <button className="btn btn-p" disabled={addBusy} onClick={addRegion}>
                  Add region
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
