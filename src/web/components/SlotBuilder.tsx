"use client";

// Ported from shared/data.js's mountScheduler (hasFormat=true, instructor
// weekly slots with a 1:1/group choice) and mountAvailBuilder (hasFormat=
// false, host slots — no format field). One component covers both, same
// as the legacy code shared the row-builder shell between them.

import { ORDER } from "@/lib/format";

export interface SlotDraft {
  day: string;
  start: number;
  end: number;
  fmt?: "group" | "1to1";
  cap: number;
}

const HOURS = Array.from({ length: 22 - 6 + 1 }, (_, i) => i + 6);

function fmtHour(h: number): string {
  const hh = Math.floor(h);
  const mm = Math.round((h - hh) * 60);
  const ap = hh < 12 ? "am" : "pm";
  let h12 = hh % 12;
  if (h12 === 0) h12 = 12;
  return h12 + (mm ? ":" + String(mm).padStart(2, "0") : "") + ap;
}

export function SlotBuilder({
  value,
  onChange,
  hasFormat,
}: {
  value: SlotDraft[];
  onChange: (v: SlotDraft[]) => void;
  hasFormat: boolean;
}) {
  function update(idx: number, patch: Partial<SlotDraft>) {
    onChange(value.map((s, i) => (i === idx ? { ...s, ...patch } : s)));
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx));
  }
  function add() {
    onChange([...value, { day: "Thu", start: 18, end: 19, fmt: "group", cap: 6 }]);
  }

  return (
    <>
      <div>
        {value.map((s, i) => (
          <div className="bldrow" key={i}>
            <select value={s.day} onChange={(e) => update(i, { day: e.target.value })}>
              {ORDER.map((d) => (
                <option key={d}>{d}</option>
              ))}
            </select>
            <select value={s.start} onChange={(e) => update(i, { start: +e.target.value })}>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
            <span className="dim small">to</span>
            <select value={s.end} onChange={(e) => update(i, { end: +e.target.value })}>
              {HOURS.map((h) => (
                <option key={h} value={h}>
                  {fmtHour(h)}
                </option>
              ))}
            </select>
            {hasFormat && (
              <select
                value={s.fmt ?? "group"}
                onChange={(e) => update(i, { fmt: e.target.value as "group" | "1to1" })}
              >
                <option value="group">Group</option>
                <option value="1to1">1:1</option>
              </select>
            )}
            <label className="small dim" style={{ display: "flex", alignItems: "center", gap: 4 }}>
              cap
              <input
                type="number"
                min={1}
                value={s.cap}
                onChange={(e) => update(i, { cap: +e.target.value })}
                style={{ width: 48 }}
              />
            </label>
            {value.length > 1 && (
              <button className="rm" title="Remove" onClick={() => remove(i)} type="button">
                &times;
              </button>
            )}
          </div>
        ))}
      </div>
      <button className="btn btn-q btn-sm" style={{ margin: "var(--s2) 0 var(--s4)" }} onClick={add} type="button">
        + Add a slot
      </button>
    </>
  );
}
