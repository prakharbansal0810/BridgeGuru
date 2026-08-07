"use client";

// A free-text list builder for an instructor/host's Bridge accomplishments
// and experience — same row-builder shell as HolidayBuilder/
// LocationListBuilder. Exists instead of a placement quiz for this
// persona: the admin-approval application (with its evidence field) is
// already the vetting step for instructors/hosts, so what was missing
// wasn't a test, it was somewhere to actually list credentials item by
// item rather than cram them into one free-text "credential" line.
export function AccomplishmentListBuilder({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
  function update(idx: number, item: string) {
    onChange(value.map((a, i) => (i === idx ? item : a)));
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
        {value.map((a, i) => (
          <div className="bldrow" key={i}>
            <input
              value={a}
              onChange={(e) => update(i, e.target.value)}
              placeholder="e.g. Runner-up, State Championship 2023"
              style={{ flex: 1 }}
            />
            <button className="rm" title="Remove" onClick={() => remove(i)} type="button">
              &times;
            </button>
          </div>
        ))}
        {!value.length && <p className="small dim">No accomplishments added yet.</p>}
      </div>
      <button className="btn btn-q btn-sm" style={{ margin: "var(--s2) 0 var(--s4)" }} onClick={add} type="button">
        + Add an accomplishment
      </button>
    </>
  );
}
