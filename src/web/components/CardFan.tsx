// A few real card faces fanned out, used as artwork on the lead tile of each
// room. Files are /public/cards/{rank}{suit}.svg, the same set the tables use.
export function CardFan({ cards }: { cards: string[] }) {
  const mid = (cards.length - 1) / 2;
  return (
    <span className="lx-fan" aria-hidden>
      {cards.map((card, i) => (
        <img
          key={card}
          src={`/cards/${card}.svg`}
          alt=""
          draggable={false}
          style={{ ["--i" as string]: i - mid }}
        />
      ))}
    </span>
  );
}
