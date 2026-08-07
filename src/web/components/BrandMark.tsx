import { Logo } from "./Logo";

// The BridgeGuru brand unit — icon + wordmark + tagline, always rendered
// together as one shape so the three pieces can't drift out of sync
// between the sidebar (rail-brand) and the mobile topbar the way separate
// hand-copied JSX in each place did before. Renders as a fragment (no
// wrapping element) so it drops straight into whichever flex row parent
// (.rail-brand or .mobile-topbar) is already laying it out; those two
// selectors in globals.css size the text differently, but the structure —
// and therefore always having the icon, wordmark, and tagline in the exact
// same relationship — is shared.
export function BrandMark({ size }: { size: number }) {
  return (
    <>
      <Logo className="logo" size={size} />
      <div className="brand-text">
        <div className="bname">
          Bridge<i>Guru</i>
        </div>
        <div className="btag">
          <span>Learn</span>
          <span className="sep">.</span>
          <span>Play</span>
          <span className="sep">.</span>
          <span>Master</span>
        </div>
      </div>
    </>
  );
}
