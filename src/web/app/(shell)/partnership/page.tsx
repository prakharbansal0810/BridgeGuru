"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState } from "react";
import { ErrorPanel } from "@/components/ErrorPanel";
import { api, type PartnershipCardRow, type PartnershipPracticeSummary, type PartnershipView } from "@/lib/api";
import { useSession } from "@/lib/session";
import { RoleNotice } from "@/components/RoleNotice";

const PRACTICE_STATUS: Record<string, string> = { not_started: "not started", in_progress: "playing", done: "done" };

function PracticeSection({ partnerName }: { partnerName: string }) {
  const [list, setList] = useState<PartnershipPracticeSummary[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const router = useRouter();

  const load = useCallback(() => api.partnershipPractices().then((r) => setList(r.practices), setError), []);
  useEffect(() => { void load(); }, [load]);

  const go = (p: Promise<{ practice: { id: string } }>) => {
    setBusy(true);
    setError(null);
    p.then((r) => router.push(`/partnership/practice/${r.practice.id}`), setError).finally(() => setBusy(false));
  };

  return (
    <section className="panel panel-b">
      <div className="spread">
        <span className="lab">Practice a deal together</span>
        <div className="btn-row">
          <button className="btn btn-q btn-sm" disabled={busy} onClick={() => go(api.startCoopDefence())}>Defend together</button>
          <button className="btn btn-q btn-sm" disabled={busy} onClick={() => go(api.startCoopDeclarer())}>Declare together</button>
          <button className="btn btn-q btn-sm" disabled={busy} onClick={() => go(api.startPartnershipPractice(true))}>Drill a shared weakness</button>
          <button className="btn btn-p btn-sm" disabled={busy} onClick={() => go(api.startPartnershipPractice(false))}>{busy ? "Dealing…" : "Deal a new hand"}</button>
        </div>
      </div>
      <p className="sub">
        <b>Deal a new hand</b> — each of you plays it alone as declarer, then compare your lines.
        <b> Drill a shared weakness</b> — same, built around a card-play mistake you both make.
        <b> Defend / Declare together</b> — one deal, live: you and your partner hold a seat each and take turns, the bot plays the other side.
      </p>
      {error != null && <ErrorPanel error={error} />}
      {!list ? (
        <p className="small dim">Loading…</p>
      ) : list.length === 0 ? (
        <p className="small dim">No practice deals yet.</p>
      ) : (
        <ul className="ptprac-list">
          {list.map((pr) => (
            <li key={pr.id}>
              <Link href={`/partnership/practice/${pr.id}`}>
                <div>
                  <strong>{pr.contract}</strong>
                  <span className="badge defence-bs-tag">
                    {pr.kind === "coop_defence" ? "Defend together" : pr.kind === "coop_declarer" ? "Declare together" : "Compare lines"}
                  </span>
                  {pr.themeLabel && <span className="badge defence-bs-tag">{pr.themeLabel}</span>}
                  {pr.headline && <span className="small dim"> · {pr.headline}</span>}
                </div>
                <span className="small dim">
                  {pr.kind === "solo_declarer"
                    ? `you: ${PRACTICE_STATUS[pr.yourStatus]} · ${partnerName}: ${PRACTICE_STATUS[pr.partnerStatus]}`
                    : pr.status === "complete" ? "complete" : "in progress"}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

const STATE_LABEL: Record<PartnershipCardRow["state"], string> = {
  agreed: "Agreed",
  split: "You differ",
  incomplete: "Not filled in",
};

function CardRow({
  row,
  themName,
  busy,
  onMine,
  onAgreed,
}: {
  row: PartnershipCardRow;
  themName: string;
  busy: boolean;
  onMine: (choice: number | null) => void;
  onAgreed: (choice: number | null) => void;
}) {
  return (
    <div className={`pcard-row is-${row.state}`}>
      <div className="pcard-q">
        <span className="lab">{row.topic}</span>
        <p>{row.question}</p>
        <span className={`pcard-state s-${row.state}`}>{STATE_LABEL[row.state]}</span>
      </div>
      <div className="pcard-answers">
        <label className="pcard-pick">
          <span className="small dim">You</span>
          <select
            value={row.mine ?? ""}
            disabled={busy}
            onChange={(e) => onMine(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">—</option>
            {row.options.map((o, i) => (
              <option key={i} value={i}>{o}</option>
            ))}
          </select>
        </label>
        <div className="pcard-pick">
          <span className="small dim">{themName}</span>
          <span className="pcard-theirs">{row.theirs === null ? "—" : row.options[row.theirs]}</span>
        </div>
        <label className="pcard-pick">
          <span className="small dim">Agreed</span>
          <select
            value={row.agreed ?? ""}
            disabled={busy}
            onChange={(e) => onAgreed(e.target.value === "" ? null : Number(e.target.value))}
          >
            <option value="">—</option>
            {row.options.map((o, i) => (
              <option key={i} value={i}>{o}</option>
            ))}
          </select>
        </label>
      </div>
    </div>
  );
}

function ActiveCard({ p, reload }: { p: PartnershipView; reload: (next: PartnershipView) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const [confirmEnd, setConfirmEnd] = useState(false);

  const save = useCallback(
    (key: string, input: { myChoice?: number | null; agreedChoice?: number | null }) => {
      setBusy(true);
      setError(null);
      api
        .setAgreement(key, input)
        .then((r) => reload(r.partnership), setError)
        .finally(() => setBusy(false));
    },
    [reload],
  );

  const end = useCallback(() => {
    setBusy(true);
    api.endPartnership(p.id).then(() => window.location.reload(), setError).finally(() => setBusy(false));
  }, [p.id]);

  const { agreed, split, incomplete, total } = p.summary;

  return (
    <>
      <section className="panel panel-b">
        <span className="lab">Partnership with {p.them.name}</span>
        <p className="sub">
          Each of you answers on your own. Where your answers don&apos;t match, the row turns amber — that&apos;s a
          conversation to have before you next sit down. Pin the outcome in the <b>Agreed</b> column.
        </p>
        <div className="pcard-summary">
          <span className="s-agreed">{agreed} agreed</span>
          <span className="s-split">{split} to resolve</span>
          <span className="s-incomplete">{incomplete} unanswered</span>
          <span className="dim small">of {total}</span>
        </div>
      </section>

      {error != null && <ErrorPanel error={error} />}

      <section className="panel panel-b pcard-list">
        {p.card.map((row) => (
          <CardRow
            key={row.key}
            row={row}
            themName={p.them.name}
            busy={busy}
            onMine={(choice) => save(row.key, { myChoice: choice })}
            onAgreed={(choice) => save(row.key, { agreedChoice: choice })}
          />
        ))}
      </section>

      <PracticeSection partnerName={p.them.name} />

      <section className="panel panel-b">
        {confirmEnd ? (
          <div className="pcard-endrow">
            <span>End the partnership with {p.them.name}? The system card is kept but archived.</span>
            <button className="btn btn-p btn-sm" disabled={busy} onClick={end}>End partnership</button>
            <button className="btn btn-q btn-sm" onClick={() => setConfirmEnd(false)}>Keep it</button>
          </div>
        ) : (
          <button className="btn btn-q btn-sm" onClick={() => setConfirmEnd(true)}>End partnership…</button>
        )}
      </section>
    </>
  );
}

function PendingReceived({ p, reload }: { p: PartnershipView; reload: (next: PartnershipView | null) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const respond = (accept: boolean) => {
    setBusy(true);
    setError(null);
    api
      .respondToInvite(p.id, accept)
      .then((r) => (accept ? reload(r.partnership) : window.location.reload()), setError)
      .finally(() => setBusy(false));
  };
  return (
    <section className="panel panel-b">
      <span className="lab">Partnership invitation</span>
      <p><b>{p.them.name}</b> has invited you to be their bridge partner on BridgeGuru.</p>
      <p className="sub">
        Accepting opens a shared system card — the set of agreements a real partnership needs to have made,
        each answered by both of you.
      </p>
      {error != null && <ErrorPanel error={error} />}
      <div className="pcard-actions">
        <button className="btn btn-p" disabled={busy} onClick={() => respond(true)}>Accept</button>
        <button className="btn btn-q" disabled={busy} onClick={() => respond(false)}>Decline</button>
      </div>
    </section>
  );
}

function PendingSent({ p }: { p: PartnershipView }) {
  const [busy, setBusy] = useState(false);
  const cancel = () => {
    setBusy(true);
    api.endPartnership(p.id).then(() => window.location.reload(), () => setBusy(false));
  };
  return (
    <section className="panel panel-b">
      <span className="lab">Invitation sent</span>
      <p>Waiting for <b>{p.them.name}</b> to accept your partnership invitation.</p>
      <button className="btn btn-q btn-sm" disabled={busy} onClick={cancel}>Cancel invitation</button>
    </section>
  );
}

function InviteForm({ onDone }: { onDone: (p: PartnershipView) => void }) {
  const [identifier, setIdentifier] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!identifier.trim()) return;
    setBusy(true);
    setError(null);
    api
      .invitePartner(identifier.trim())
      .then((r) => onDone(r.partnership), setError)
      .finally(() => setBusy(false));
  };
  return (
    <section className="panel panel-b">
      <span className="lab">Start a partnership</span>
      <p className="sub">
        Invite the person you play with. Enter the email they signed up with (or their username, for a
        child account). One partnership at a time.
      </p>
      {error != null && <ErrorPanel error={error} />}
      <form className="pcard-invite" onSubmit={submit}>
        <input
          className="field"
          value={identifier}
          placeholder="partner@example.com"
          onChange={(e) => setIdentifier(e.target.value)}
        />
        <button className="btn btn-p" disabled={busy || !identifier.trim()}>{busy ? "Sending…" : "Send invitation"}</button>
      </form>
    </section>
  );
}

export default function PartnershipPage() {
  const router = useRouter();
  const { hasRole, isSignedIn, loading } = useSession();
  const [p, setP] = useState<PartnershipView | null>(null);
  const [loaded, setLoaded] = useState(false);
  const [error, setError] = useState<unknown>(null);

  useEffect(() => {
    if (!loading && !isSignedIn) router.replace("/auth");
  }, [isSignedIn, loading, router]);

  useEffect(() => {
    api.partnership().then((r) => setP(r.partnership), setError).finally(() => setLoaded(true));
  }, []);

  if (loading || !isSignedIn) return null;
  if (!hasRole("learner")) return <RoleNotice feature="Partnership practice" />;

  return (
    <>
      <div className="phead">
        <span className="lab">My partnership</span>
        <h1>The agreements, written down</h1>
        <p className="sub">
          A bridge partnership is a set of shared agreements. Here you both fill in the same system card
          on your own, and BridgeGuru shows you exactly where you think you agree but don&apos;t.
        </p>
      </div>

      {error != null && <ErrorPanel error={error} />}
      {!loaded ? (
        <section className="panel panel-b"><p className="dim">Loading…</p></section>
      ) : p == null ? (
        <InviteForm onDone={setP} />
      ) : p.status === "active" ? (
        <ActiveCard p={p} reload={setP} />
      ) : p.awaitingMyReply ? (
        <PendingReceived p={p} reload={setP} />
      ) : (
        <PendingSent p={p} />
      )}
    </>
  );
}
