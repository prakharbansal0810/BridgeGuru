import Link from "next/link";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";

const journey = [
  ["01", "Learn the essentials", "Build a clear mental model of the table, auction, contract and play."],
  ["02", "Understand your level", "Use placement to identify strengths, gaps and the right starting point."],
  ["03", "Learn with an instructor", "Turn concepts into confident decisions in a focused live session."],
  ["04", "Practise with purpose", "Revisit the same ideas through guided deals and visible progress."],
] as const;

export default function Home() {
  return (
    <>
      <section className="home-hero">
        <div>
          <span className="lab">{BRAND_NAME} · {BRAND_TAGLINE}</span>
          <h1>Learn Bridge with clarity.<br />Play with confidence.</h1>
          <p className="sub">A guided learning platform that combines strong foundations, meaningful placement and expert instruction—so every learner knows what to learn next and why.</p>
          <div className="btn-row home-actions">
            <Link className="btn btn-p" href="/foundations">Start with the essentials &rarr;</Link>
            <Link className="btn btn-q" href="/find-instructor">Explore instructors</Link>
          </div>
        </div>
        <aside className="home-promise" aria-label={`${BRAND_NAME} learning promise`}>
          <span className="lab">The {BRAND_NAME} approach</span>
          <p className="home-promise-quote">Good Bridge is more than knowing the rules. It is learning to reason, communicate and decide with a partner.</p>
          <div className="suit-row" aria-hidden="true"><span>♠</span><span className="red-suit">♥</span><span className="red-suit">♦</span><span>♣</span></div>
        </aside>
      </section>

      <section className="home-section">
        <div className="section-heading">
          <div><span className="lab">A connected learning journey</span><h2>From first principles to better decisions</h2></div>
          <p className="small muted">{BRAND_NAME} connects self-paced foundations with human instruction and purposeful practice.</p>
        </div>
        <div className="journey-grid">
          {journey.map(([number, title, copy]) => <article className="journey-card" key={number}><span className="journey-number">{number}</span><h3>{title}</h3><p className="small muted">{copy}</p></article>)}
        </div>
      </section>

      <section className="home-section home-split">
        <div className="panel"><div className="panel-b home-audience"><span className="lab">For learners</span><h2>A learning path built around you</h2><p className="muted">Begin with the essentials, understand your current level and work with an instructor who can build on what you already know.</p><Link className="btn btn-p" href="/register/learner">Create a learner account &rarr;</Link></div></div>
        <div className="panel"><div className="panel-b home-audience"><span className="lab">For instructors</span><h2>Teach with structure, not constraints</h2><p className="muted">Support one learner or a group with shared foundational material, clearer learner context and a more consistent teaching workflow.</p><Link className="btn btn-q" href="/register/instructor">Apply as an instructor &rarr;</Link></div></div>
      </section>
    </>
  );
}
