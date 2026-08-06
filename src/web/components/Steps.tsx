// Ported from every register-*.html's inline steps() helper.
export function Steps({ now, labels }: { now: number; labels: string[] }) {
  return (
    <div className="steps">
      {labels.map((label, i) => {
        const n = i + 1;
        const cls = n < now ? "done" : n === now ? "now" : "";
        return (
          <span key={label} className={cls}>
            {label}
          </span>
        );
      })}
    </div>
  );
}
