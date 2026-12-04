// The landing page's table seen from above: your hand face up at the bottom,
// the other two seats face down at the sides. Pure decoration, so it is hidden
// from assistive tech. Card faces are the same /public/cards set the tables use.

const SOUTH = ["AS", "8S", "KH", "6H", "JC", "3C", "10D"];
const SIDE = 7;

function spread(count: number) {
  const mid = (count - 1) / 2;
  return Array.from({ length: count }, (_, n) => ({ ["--i" as string]: n - mid }));
}

export function TableHands() {
  return (
    <div className="lx-hands" aria-hidden>
      {(["west", "east"] as const).map((seat) => (
        <span key={seat} className={`lx-hand is-${seat}`}>
          {spread(SIDE).map((style, n) => <i key={n} className="lx-cardback" style={style} />)}
        </span>
      ))}
      <span className="lx-hand is-south">
        {SOUTH.map((card, n) => (
          <img key={card} src={`/cards/${card}.svg`} alt="" draggable={false} style={spread(SOUTH.length)[n]} />
        ))}
      </span>
    </div>
  );
}
