import Link from "next/link";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";

const journey = [
  ["01", "Learn the essentials", "The table, the auction, the play — the mental model behind every hand."],
  ["02", "Find your level", "One deal, bid and played. An honest read on where you stand."],
  ["03", "Discover your weak spots", "Every card scored against perfect play, so the gaps you can't see become obvious."],
  ["04", "Practise what matters", "Fresh, targeted deals — including the skills you can't drill alone, like defence."],
  ["05", "See yourself improve", "Transparent progress on every skill. Never a hidden score."],
] as const;

export default function Home() {
  return (
    <>
      <section className="home-hero">
        <div>
          <span className="lab">{BRAND_NAME} · {BRAND_TAGLINE}</span>
          <h1>Know where you&apos;re losing.<br />Know how to improve.</h1>
          <p className="sub">See where you lose tricks, uncover the skills holding you back, and practise exactly what will make you better. Expert coaching when you need it.</p>
          <div className="btn-row home-actions">
            <Link className="btn btn-p" href="/learner-quiz">Find My Level</Link>
            <Link className="btn btn-q" href="/daily">Play Today&apos;s Deal</Link>
          </div>
          <p className="home-ambition">From your first hand to your best Bridge.</p>
        </div>
        <aside className="home-promise" aria-label={`${BRAND_NAME} learning promise`}>
          <span className="lab">The {BRAND_NAME} approach</span>
          <p className="home-promise-quote">Good Bridge is more than knowing the rules. It is learning to reason, communicate and decide with a partner.</p>
          <div className="suit-row" aria-hidden="true"><span>♠</span><span className="red-suit">♥</span><span className="red-suit">♦</span><span>♣</span></div>
        </aside>
      </section>

      <section className="home-section">
        <div className="section-heading">
          <div><span className="lab">How it works</span><h2>Find the gap. Close the gap.</h2></div>
          <p className="small muted">Self-paced learning, an honest diagnosis, and the practice that actually moves your game — with expert instructors when you want one.</p>
        </div>
        <div className="journey-grid">
          {journey.map(([number, title, copy]) => <article className="journey-card" key={number}><span className="journey-number">{number}</span><h3>{title}</h3><p className="small muted">{copy}</p></article>)}
        </div>
      </section>

      <section className="home-section home-split">
        <div className="panel"><div className="panel-b home-audience"><span className="lab">For learners</span><h2>A path built around your game</h2><p className="muted">Start with the essentials, find your level, then work on exactly what&apos;s holding you back. Every session ends with a clear next step, and an expert instructor is one tap away whenever you want one.</p><p className="home-instructor-value">Your pace. Your goals. Your progress. Your game.</p><Link className="btn btn-p" href="/register/learner">Create a learner account &rarr;</Link></div></div>
        <div className="panel"><div className="panel-b home-audience"><span className="lab">For instructors</span><h2>Know what every student needs next.</h2><p className="muted">See each student&apos;s strengths and gaps. Assign targeted practice instantly. Spend less time preparing and more time teaching.</p><p className="home-instructor-value">Your students. Your expertise. Your content. Your income.</p><Link className="btn btn-q" href="/register/instructor">Start Teaching &rarr;</Link></div></div>
      </section>
    </>
  );
}
