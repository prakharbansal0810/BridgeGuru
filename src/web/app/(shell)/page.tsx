"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { BRAND_NAME, BRAND_TAGLINE } from "@/lib/brand";
import { useSession } from "@/lib/session";
import { workspaceHref } from "@/lib/workspace";

const journey = [
  ["01", "Play", "Bid and play a real deal."],
  ["02", "Understand", "See the decisions costing you tricks."],
  ["03", "Improve", "Practise a targeted hand and let your instructor review it."],
] as const;

export default function Home() {
  const router = useRouter();
  const { user } = useSession();

  useEffect(() => {
    if (user) router.replace(workspaceHref(user));
  }, [user, router]);

  // AppShell owns the session-loading state, so this page is reached only
  // once the public view or the signed-in redirect can be chosen safely.
  if (user) return null;

  return (
    <>
      <section className="home-hero">
        <div>
          <span className="lab">{BRAND_NAME} · {BRAND_TAGLINE}</span>
          <h1>Know where you&apos;re losing tricks. Practise what fixes it.</h1>
          <p className="sub">Play a short assessment, get a clear next step, and improve with reviewed deals or an instructor.</p>
          <div className="btn-row home-actions">
            <Link className="btn btn-p" href="/learner-quiz">Find my level</Link>
            <Link className="btn btn-q" href="/daily">Play today&apos;s deal</Link>
          </div>
          <Link className="home-instructor-link" href="/register/instructor">Teaching Bridge? See the instructor workspace &rarr;</Link>
        </div>
        <aside className="home-outcome" aria-label="Example learning outcome">
          <span className="lab">Example improvement loop</span>
          <ol>
            <li><strong>Opening lead</strong><span>Cost 2 tricks</span></li>
            <li><strong>Targeted practice</strong><span>One fresh deal assigned</span></li>
            <li><strong>Next attempt</strong><span>Correct choice</span></li>
          </ol>
        </aside>
      </section>

      <section className="home-section">
        <div className="section-heading">
          <div><span className="lab">How it works</span><h2>One clear path from play to progress.</h2></div>
        </div>
        <div className="journey-grid">
          {journey.map(([number, title, copy]) => <article className="journey-card" key={number}><span className="journey-number">{number}</span><h3>{title}</h3><p className="small muted">{copy}</p></article>)}
        </div>
      </section>

      <section className="home-section home-bridge-intro">
        <div className="home-bridge-copy">
          <span className="lab">Built for Contract Bridge</span>
          <h2>Learn the game. Understand your decisions. Improve with a partner.</h2>
          <p>
            Contract Bridge is a four-player partnership card game built around bidding, planning and card play.
            Every deal is a fresh problem that rewards memory, logical thinking, communication and teamwork.
          </p>
          <p>
            {BRAND_NAME} helps you learn those skills through real deals: see which decisions cost tricks, practise
            the skill again, and share the evidence with your instructor.
          </p>
          <p>
            New players can build confidence in a clear order—from the table and suits to tricks, bidding and a
            complete hand. As your game develops, each mistake becomes a focused practice goal, helping you and
            your partner make clearer, more confident decisions together.
          </p>
          <p>
            Bridge is an international mind sport whose world federation is recognised by the International
            Olympic Committee. For young learners, it makes concentration, memory, number sense, planning and
            communication part of a social game. Every deal asks them to listen, weigh evidence, make a choice and
            learn from the result—useful habits for school and beyond.
          </p>
          <Link className="btn btn-p" href="/foundations">New to Bridge? Start with the basics &rarr;</Link>
        </div>

        <div className="home-bridge-glance" aria-label="Bridge at a glance">
          <span className="lab">Bridge at a glance</span>
          <div className="home-suit-grid" aria-label="The four suits in a deck of cards">
            <div><b aria-hidden="true">♠</b><span>Spades</span><small>Major suit</small></div>
            <div><b className="red-suit" aria-hidden="true">♥</b><span>Hearts</span><small>Major suit</small></div>
            <div><b className="red-suit" aria-hidden="true">♦</b><span>Diamonds</span><small>Minor suit</small></div>
            <div><b aria-hidden="true">♣</b><span>Clubs</span><small>Minor suit</small></div>
          </div>
          <div className="home-bridge-facts">
            <span><strong>4</strong> players</span>
            <span><strong>2</strong> partnerships</span>
            <span><strong>13</strong> cards each</span>
          </div>
          <div className="home-deal">
            <span className="lab">One deal · four seats</span>
            <div className="home-deal-table" role="img" aria-label="A Bridge table with North opposite South and East opposite West">
              <span className="home-deal-seat north"><b>N</b><small>North</small></span>
              <span className="home-deal-seat east"><b>E</b><small>East</small></span>
              <span className="home-deal-seat south"><b>S</b><small>South</small></span>
              <span className="home-deal-seat west"><b>W</b><small>West</small></span>
              <div className="home-deal-felt" aria-hidden="true">
                <i /><i /><i /><i />
                <strong>Deal</strong>
              </div>
            </div>
            <p><b>North–South</b> and <b>East–West</b> play as partnerships.</p>
          </div>
        </div>
      </section>
    </>
  );
}
