"use client";

// A simple date-list builder for an instructor/host's declared
// holidays/breaks — the UI side of the `holidays` jsonb column that
// occurrencesForBooking() (lib/server/booking/occurrences.ts) already
// skips when computing a booking's dated calendar. Same row-builder shell
// as SlotBuilder, but each row is just one date.

export function HolidayBuilder({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  function update(idx: number, date: string) {
    onChange(value.map((d, i) => (i === idx ? date : d)));
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx));
  }
  function add() {
    onChange([...value, ""]);
  }

  return (
    <>
      <div>
        {value.map((d, i) => (
          <div className="bldrow" key={i}>
            <input type="date" value={d} onChange={(e) => update(i, e.target.value)} />
            <button className="rm" title="Remove" onClick={() => remove(i)} type="button">
              &times;
            </button>
          </div>
        ))}
        {!value.length && <p className="small dim">No holidays declared — classes run every scheduled week.</p>}
      </div>
      <button className="btn btn-q btn-sm" style={{ margin: "var(--s2) 0 var(--s4)" }} onClick={add} type="button">
        + Add a holiday/break date
      </button>
    </>
  );
}
