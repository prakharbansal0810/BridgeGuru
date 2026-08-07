"use client";

import { useState } from "react";
import { api } from "@/lib/api";
import { todayISO } from "@/lib/format";
import { useSession } from "@/lib/session";

/**
 * The structured, filter-free way to agree on a real address (see
 * lib/server/messaging/service.ts's proposeMeeting doc comment). `location`
 * is a dropdown built from the recipient's own declared places — never a
 * text field — so there's no free-text address field to ever have to
 * filter for contact info in the first place. Renders nothing if the
 * recipient hasn't declared any in-person location.
 */
export function ProposeMeetingButton({
  recipientId,
  locations,
  onSent,
}: {
  recipientId: string;
  locations: string[];
  onSent?: () => void;
}) {
  const { isVerified } = useSession();
  const [open, setOpen] = useState(false);
  const [location, setLocation] = useState(locations[0] ?? "");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState(false);

  if (locations.length === 0) return null;

  async function send() {
    setError(null);
    if (!location || !date || !time) {
      setError("Pick a location, date, and time.");
      return;
    }
    setBusy(true);
    try {
      await api.proposeMeeting(recipientId, location, date, time);
      setSent(true);
      setOpen(false);
      onSent?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong.");
    } finally {
      setBusy(false);
    }
  }

  if (!open) {
    return (
      <button className="btn btn-q" style={{ width: "100%", marginTop: "var(--s2)" }} onClick={() => setOpen(true)}>
        📍 Propose a meeting
      </button>
    );
  }

  return (
    <div className="panel" style={{ marginTop: "var(--s2)" }}>
      <div className="panel-b">
        <span className="lab">Propose a meeting</span>
        {sent && (
          <p className="small" style={{ color: "var(--good)", marginTop: "var(--s2)" }}>
            Sent.
          </p>
        )}
        <label className="field" style={{ marginTop: "var(--s2)" }}>
          <span className="lab">Location</span>
          <select value={location} onChange={(e) => setLocation(e.target.value)}>
            {locations.map((loc) => (
              <option key={loc} value={loc}>
                {loc}
              </option>
            ))}
          </select>
        </label>
        <div className="grid g-2">
          <label className="field">
            <span className="lab">Date</span>
            <input type="date" min={todayISO()} value={date} onChange={(e) => setDate(e.target.value)} />
          </label>
          <label className="field">
            <span className="lab">Time</span>
            <input type="time" value={time} onChange={(e) => setTime(e.target.value)} />
          </label>
        </div>
        {error && (
          <p className="small" style={{ color: "var(--warn)", margin: "var(--s2) 0" }}>
            {error}
          </p>
        )}
        <div className="row" style={{ gap: "var(--s2)" }}>
          <button className="btn btn-p btn-sm" disabled={busy || !isVerified} onClick={send}>
            Send proposal
          </button>
          <button className="btn btn-q btn-sm" disabled={busy} onClick={() => setOpen(false)}>
            Cancel
          </button>
        </div>
      </div>
    </div>
  );
}
