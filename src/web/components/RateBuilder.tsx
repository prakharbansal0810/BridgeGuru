"use client";

// Multi-region rate builder — the registration wizards previously hardcoded
// a single "IN" rate row (InstructorRate/HostRate are already arrays at the
// type/backend level; see lib/api/types.ts and PRODUCT_LIMITS-equivalent
// rates jsonb in prisma/schema.prisma). This lets an instructor/host
// declare a different rate per region up front, the same way the directory
// pages already read whichever region's rate matches the visitor
// (find-instructor/find-partner's own region switch).
import type { Region } from "@/lib/api/types";
import { money } from "@/lib/format";

interface RateRow {
  region: string;
}

/**
 * @param fields - which numeric keys this rate shape has (`["one", "grp"]`
 *   for an instructor's 1:1/group rates, `["fee"]` for a host's flat fee)
 *   and the label to show for each.
 */
export function RateBuilder<T extends RateRow>({
  value,
  onChange,
  regions,
  fields,
  emptyRow,
}: {
  value: T[];
  onChange: (v: T[]) => void;
  regions: Record<string, Region>;
  fields: { key: keyof T; label: string }[];
  emptyRow: T;
}) {
  const regionCodes = Object.keys(regions).sort();
  const usedCodes = new Set(value.map((r) => r.region));
  const availableToAdd = regionCodes.filter((c) => !usedCodes.has(c));

  function update(idx: number, patch: Partial<T>) {
    onChange(value.map((r, i) => (i === idx ? { ...r, ...patch } : r)));
  }
  function remove(idx: number) {
    onChange(value.filter((_, i) => i !== idx));
  }
  function add() {
    const region = availableToAdd[0] ?? regionCodes[0] ?? "IN";
    onChange([...value, { ...emptyRow, region }]);
  }

  return (
    <>
      <div>
        {value.map((row, i) => {
          const r = regions[row.region];
          return (
            <div className="bldrow" key={i}>
              <select value={row.region} onChange={(e) => update(i, { region: e.target.value } as Partial<T>)}>
                {regionCodes.map((c) => (
                  <option key={c} value={c} disabled={c !== row.region && usedCodes.has(c)}>
                    {regions[c]?.name ?? c}
                  </option>
                ))}
              </select>
              {fields.map((f) => (
                <label className="small dim" key={String(f.key)} style={{ display: "flex", alignItems: "center", gap: 4 }}>
                  {f.label}
                  <input
                    type="number"
                    min={0}
                    value={Number(row[f.key] ?? 0)}
                    onChange={(e) => update(i, { [f.key]: +e.target.value } as Partial<T>)}
                    style={{ width: 84 }}
                  />
                </label>
              ))}
              {r && (
                <span className="small dim">
                  {fields.map((f) => money(regions, row.region, Number(row[f.key] ?? 0))).join(" / ")}
                </span>
              )}
              {value.length > 1 && (
                <button className="rm" title="Remove" onClick={() => remove(i)} type="button">
                  &times;
                </button>
              )}
            </div>
          );
        })}
      </div>
      <button
        className="btn btn-q btn-sm"
        style={{ margin: "var(--s2) 0 var(--s4)" }}
        onClick={add}
        type="button"
        disabled={!regionCodes.length}
      >
        + Add a region&rsquo;s rate
      </button>
    </>
  );
}
