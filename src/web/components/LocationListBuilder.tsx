"use client";

// A free-text list builder for the cities/areas an instructor can teach
// in-person in — same row-builder shell as HolidayBuilder/SlotBuilder, one
// text input per row instead of a date or time picker.
export function LocationListBuilder({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  function update(idx: number, location: string) {
    onChange(value.map((l, i) => (i === idx ? location : l)));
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
        {value.map((l, i) => (
          <div className="bldrow" key={i}>
            <input
              value={l}
              onChange={(e) => update(i, e.target.value)}
              placeholder="e.g. Mumbai — Bandra Bridge Club"
              style={{ flex: 1 }}
            />
            <button className="rm" title="Remove" onClick={() => remove(i)} type="button">
              &times;
            </button>
          </div>
        ))}
        {!value.length && <p className="small dim">No in-person locations added yet.</p>}
      </div>
      <button className="btn btn-q btn-sm" style={{ margin: "var(--s2) 0 var(--s4)" }} onClick={add} type="button">
        + Add a location
      </button>
    </>
  );
}
