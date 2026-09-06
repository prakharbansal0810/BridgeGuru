import "server-only";

// The curriculum spine: the durable *principles* of the game — the one-line
// rules of thumb every classic teaching text repeats — arranged in a clear
// order from "your first bid" to "reading the whole deal". Each one is a
// spaced-repetition card: a statement, why it holds, and a single check.
//
// These are widely-agreed teaching maxims, deliberately phrased for recall.
// They are NOT yet instructor-reviewed — they carry a `reviewed` flag and
// appear in /admin/content-review like the rest of the launch corpus.

/**
 * Optional card layout shown above a check as real card faces, so the learner
 * reads a hand instead of parsing "♠K J 7 5 ♥A Q 9 8 4 2 …" from a sentence.
 * `hand` is a full 13-card hand as four space-separated groups in S H D C order
 * ("KJ75 AQ98432 3 K6", "-" for a void). `holdings` is one or more named
 * part-suit holdings in a single suit (declarer opposite dummy, partner's lead
 * and your cards, …). Ranks use A K Q J T 9…2.
 */
export type PrincipleScene =
  | { kind: "hand"; cards: string }
  | { kind: "holdings"; suit: "S" | "H" | "D" | "C"; rows: { label: string; ranks: string }[] };

export interface Principle {
  key: string;
  stage: string;
  /** The maxim itself — short, quotable. */
  statement: string;
  /** One or two sentences on why it holds and when to bend it. */
  why: string;
  check: { question: string; options: string[]; correctIndex: number; explanation: string; scene?: PrincipleScene };
}

export interface CurriculumStage {
  key: string;
  title: string;
  blurb: string;
}

export const CURRICULUM_STAGES: readonly CurriculumStage[] = [
  { key: "opening", title: "Opening the bidding", blurb: "What your first call promises." },
  { key: "responding", title: "Responding and raising", blurb: "Finding the fit and the level." },
  { key: "declarer", title: "Declarer planning", blurb: "Count first, play second." },
  { key: "leads", title: "Opening leads", blurb: "The blind choice that sets the defence." },
  { key: "defence", title: "Defence in partnership", blurb: "Two hands, one plan." },
  { key: "counting", title: "Counting the deal", blurb: "Turn clues into certainty." },
];

export const PRINCIPLES: readonly Principle[] = [
  // --- Opening the bidding ---
  {
    key: "open-longest-suit",
    stage: "opening",
    statement: "Open your longest suit — with two of equal length, the higher-ranking (except two five-card suits: bid the higher first anyway).",
    why: "The first bid starts a description. Naming length where you have it gives partner the most useful picture and the most room to reply.",
    check: {
      question: "With this hand, what do you open?",
      options: ["1♠", "1♥", "1NT"],
      correctIndex: 1,
      explanation: "Six hearts is your longest suit — open 1♥ and show the spades later if there's room.",
      scene: { kind: "hand", cards: "KJ75 AQ98432 3 K6" },
    },
  },
  {
    key: "1nt-is-a-picture",
    stage: "opening",
    statement: "A 1NT opening is a picture bid: balanced, in your agreed range, in one call.",
    why: "It shows shape and strength together, so partner can place the contract immediately. Bidding a suit first and notrump later shows a different, unbalanced hand.",
    check: {
      question: "Playing a 15–17 1NT, you hold this (16 HCP, balanced). Best opening?",
      options: ["1♦ then rebid notrump", "1NT", "1♣"],
      correctIndex: 1,
      explanation: "Balanced and 15–17: open 1NT and the whole hand is described in one bid.",
      scene: { kind: "hand", cards: "AQ4 KJ5 Q972 K3" },
    },
  },
  {
    key: "rule-of-20",
    stage: "opening",
    statement: "Rule of 20: open a borderline hand if HCP plus the lengths of your two longest suits reaches 20.",
    why: "It rewards shape. A 11-count with 5-5 plays far better than a flat 11-count, and the rule lets the shapely hand in.",
    check: {
      question: "This hand is 10 HCP. Does the Rule of 20 let you open?",
      options: ["10 + 5 + 5 = 20 — open", "10 is not enough — pass", "Open only if vulnerable"],
      correctIndex: 0,
      explanation: "10 HCP plus 5 + 5 in the long suits makes 20 — open 1♠, planning to bid hearts next.",
      scene: { kind: "hand", cards: "AQT64 KJ973 5 82" },
    },
  },
  {
    key: "preempt-describes",
    stage: "opening",
    statement: "A preempt describes, it doesn't destroy: a long weak suit, few defensive tricks, and nothing more to say.",
    why: "The whole hand is shown in one jump. Bidding again later (unless partner forces) breaks the promise and misleads partner about your strength.",
    check: {
      question: "You open 3♦ on a 7-card suit and 6 HCP. Partner raises to 4♦; the opponents bid 4♠. You should…",
      options: ["Bid 5♦ — you have a seventh trump", "Pass — you've already shown your hand", "Double for penalty"],
      correctIndex: 1,
      explanation: "The 3♦ opening told the whole story. Partner is in charge now; pass.",
    },
  },
  // --- Responding and raising ---
  {
    key: "support-with-support",
    stage: "responding",
    statement: "Support partner's major with support: eight trumps is a fit, and a fit is worth bidding.",
    why: "An eight-card fit usually gives control of the hand and an extra trick from ruffing. Showing it early sets the right level fast.",
    check: {
      question: "Partner opens 1♠. With this hand, best call?",
      options: ["1NT", "2♦", "2♠"],
      correctIndex: 2,
      explanation: "Four-card support and about 8 points — raise to 2♠ and tell partner the fit exists.",
      scene: { kind: "hand", cards: "K974 A83 QT62 54" },
    },
  },
  {
    key: "new-suit-forcing",
    stage: "responding",
    statement: "A new suit by an unpassed responder is forcing — opener must bid again.",
    why: "It lets responder explore without fear of being left in a silly spot. Partner cannot pass, so you can bid a three-card suit to keep the auction alive.",
    check: {
      question: "1♥ – 1♠. Opener holds a minimum balanced hand with two small spades. Opener must…",
      options: ["Pass — responder might be weak", "Bid — a new suit is forcing", "Double"],
      correctIndex: 1,
      explanation: "Responder's 1♠ is forcing; opener bids on, typically 1NT with this hand.",
    },
  },
  {
    key: "raise-shows-limit",
    stage: "responding",
    statement: "A simple raise shows a limit, not a lust: about 6–9 support points, no more.",
    why: "Partner needs to know how high to go. Overstating a raise pushes the partnership past a making part-score into a failing game.",
    check: {
      question: "Partner opens 1♥. With this hand (13 HCP, 4 trumps), best call?",
      options: ["2♥", "A forcing raise / 2NT+ showing game values", "4♥ at once"],
      correctIndex: 1,
      explanation: "This is game-forcing values with a fit — start with a forcing raise, not a limp 2♥.",
      scene: { kind: "hand", cards: "5 KQ84 AJ97 KT63" },
    },
  },
  {
    key: "captain-of-the-auction",
    stage: "responding",
    statement: "When partner has shown a narrow range, you are captain: you place the contract.",
    why: "After a 1NT opening or a limit raise, one hand is known within 2–3 points. The other hand adds the two together and decides — no more asking.",
    check: {
      question: "Partner opens 1NT (15–17). You hold a balanced 10 count. You should…",
      options: ["Invite with 2NT", "Pass and hope", "Bid 3NT — you know the combined range is 25–27"],
      correctIndex: 2,
      explanation: "15–17 plus 10 is 25–27, enough for game. As captain, bid 3NT.",
    },
  },
  // --- Declarer planning ---
  {
    key: "count-before-you-play",
    stage: "declarer",
    statement: "Before trick one: in notrump count winners, in a suit count losers.",
    why: "The count turns a vague hand into a specific problem — 'seven winners, need two more from diamonds' — and the plan writes itself.",
    check: {
      question: "You reach 4♠ with a solid trump suit. Your first move at trick one is to…",
      options: ["Draw trumps immediately", "Count your losers and look for ways to avoid them", "Cash your side aces"],
      correctIndex: 1,
      explanation: "In a suit contract, count losers first — then decide whether to ruff, discard, or finesse them away.",
    },
  },
  {
    key: "dont-cash-winners-early",
    stage: "declarer",
    statement: "Don't cash a winner you'll need as an entry later.",
    why: "A trick taken at the wrong moment strands the tricks it should have unlocked. Establish the long suit while the entry to it is still there.",
    check: {
      question: "Dummy has no other entry. To make full use of the diamonds you should…",
      options: ["Cash ♦A K, then hope", "Duck the first diamond, keeping ♦A K as the entry and the length", "Cash all your other winners first"],
      correctIndex: 1,
      explanation: "Duck once so the suit is set up while dummy's ♦A K still provide the entry to the long cards.",
      scene: { kind: "holdings", suit: "D", rows: [{ label: "Dummy", ranks: "AKQ54" }, { label: "You", ranks: "73" }] },
    },
  },
  {
    key: "finesse-into-safe-hand",
    stage: "declarer",
    statement: "Lead toward the honour you hope to score; take losing finesses into the hand that can't hurt you.",
    why: "Direction is everything. Finessing through the danger hand risks a fast run of the opponents' suit; losing to the safe hand costs only the finesse.",
    check: {
      question: "In 3NT the danger is a heart switch from West. You must guess a queen for your ninth trick. You should finesse…",
      options: ["Into West — the danger hand", "Into East — a heart from East is harmless", "Neither — cash out for eight"],
      correctIndex: 1,
      explanation: "Take the finesse that loses (if it loses) to East, who cannot profitably lead a heart through your holding.",
    },
  },
  {
    key: "eight-ever-nine-never",
    stage: "declarer",
    statement: "Eight ever, nine never: with eight cards missing the queen, finesse; with nine, play for the drop.",
    why: "A rule of thumb from the odds. It's close, and other clues (a preempt, a count) override it — but with no information, follow it.",
    check: {
      question: "Nine spades, missing the ♠Q, no other clues. Best line?",
      options: ["Cash the ace and king — play for the drop", "Finesse East for the queen", "Duck a round first"],
      correctIndex: 0,
      explanation: "Nine cards missing the queen: 'nine never' — cash the top cards and hope the queen falls.",
      scene: { kind: "holdings", suit: "S", rows: [{ label: "You", ranks: "AK94" }, { label: "Dummy", ranks: "J8732" }] },
    },
  },
  // --- Opening leads ---
  {
    key: "fourth-best",
    stage: "leads",
    statement: "Against notrump, lead fourth-best of your longest and strongest suit.",
    why: "Length wins the race in notrump. Keeping your honours guarded while attacking your long suit develops tricks without giving any away.",
    check: {
      question: "Against 3NT, no clue from the auction. Which club do you lead?",
      options: ["♣K", "♣6", "♣3"],
      correctIndex: 2,
      explanation: "Fourth-best of your longest, strongest suit is the ♣3.",
      scene: { kind: "holdings", suit: "C", rows: [{ label: "You", ranks: "KJ863" }] },
    },
  },
  {
    key: "top-of-sequence",
    stage: "leads",
    statement: "From a touching honour sequence, lead the top card.",
    why: "It can't cost — the cards are equals — and it tells partner you hold the ones just below it, so they can read the suit.",
    check: {
      question: "Against 3NT, which diamond do you lead?",
      options: ["♦4", "♦Q", "♦10"],
      correctIndex: 1,
      explanation: "Top of the Q-J-10 sequence: lead the queen.",
      scene: { kind: "holdings", suit: "D", rows: [{ label: "You", ranks: "QJT4" }] },
    },
  },
  {
    key: "through-strength",
    stage: "leads",
    statement: "Lead through strength, up to weakness.",
    why: "A card led through dummy's honours lets partner's cards sit over them; a card led toward dummy's weakness keeps declarer guessing.",
    check: {
      question: "Dummy is on your left. Leading a spade now is generally…",
      options: ["Good — you lead through dummy's strength toward partner", "Bad — never lead a suit dummy has honours in", "Only right if you hold the ace"],
      correctIndex: 0,
      explanation: "Leading through dummy's K-Q means partner's cards play last — the classic 'through strength'.",
      scene: { kind: "holdings", suit: "S", rows: [{ label: "Dummy (left)", ranks: "KQ5" }] },
    },
  },
  {
    key: "trump-lead-passive",
    stage: "leads",
    statement: "When nothing attacks, a trump lead is safe and cuts declarer's ruffs.",
    why: "If dummy is likely to ruff losers, reducing its trumps one at a time takes those ruffs away — and a trump almost never costs a trick.",
    check: {
      question: "The auction 1♥–1♠–2♠–4♠ suggests dummy will be short in hearts. With no attacking lead, consider…",
      options: ["A low trump, to cut the heart ruffs in dummy", "Your singleton heart", "Cashing an unsupported ace"],
      correctIndex: 0,
      explanation: "When dummy has taken a preference to a suit and rates to be short elsewhere, a trump lead removes its ruffs.",
    },
  },
  // --- Defence in partnership ---
  {
    key: "second-hand-low",
    stage: "defence",
    statement: "Second hand low, third hand high.",
    why: "Playing low in second seat makes declarer commit first; playing high in third seat stops declarer winning cheaply and promotes partner's cards.",
    check: {
      question: "Declarer leads a low spade from dummy toward their hand. You are next to play (second hand). Normally…",
      options: ["Play the king", "Play low", "Play the 6 then the king"],
      correctIndex: 1,
      explanation: "Second hand low — don't spend the king on air; make declarer guess.",
      scene: { kind: "holdings", suit: "S", rows: [{ label: "You (2nd hand)", ranks: "K63" }] },
    },
  },
  {
    key: "return-partners-suit",
    stage: "defence",
    statement: "Return the suit partner led — usually.",
    why: "Partner chose that suit for a reason; continuing it finishes the job of setting up your long tricks before declarer can set up theirs. Deviate only with a clear better plan.",
    check: {
      question: "Partner leads the ♥4 against 3NT, you win the ♥A. With no compelling reason to switch, you should…",
      options: ["Return a heart", "Cash a winner in another suit", "Lead a trump"],
      correctIndex: 0,
      explanation: "Return partner's suit to keep developing it while you still hold an entry.",
    },
  },
  {
    key: "cover-an-honour",
    stage: "defence",
    statement: "Cover an honour with an honour — when it can promote a card.",
    why: "Covering the second of two touching honours, or covering when you have nothing to promote, just helps declarer. Cover the honour that could promote your side's spot cards.",
    check: {
      question: "Dummy leads the ♦J. Covering with your queen…",
      options: ["Promotes a possible ♦10 or ♦9 in partner's hand", "Is always wrong", "Only helps if you also hold the king"],
      correctIndex: 0,
      explanation: "Covering the jack with the queen can set up a spot card for partner — the reason to cover.",
      scene: { kind: "holdings", suit: "D", rows: [{ label: "Dummy leads", ranks: "J" }, { label: "You", ranks: "Q72" }] },
    },
  },
  {
    key: "signal-attitude-first",
    stage: "defence",
    statement: "On partner's lead, your first duty is attitude: high = I like it, low = I don't.",
    why: "Partner needs to know whether to keep leading the suit. Count and suit-preference come later; attitude is the first message.",
    check: {
      question: "Partner leads the ♠A and you want them to continue spades. You play the…",
      options: ["♠4", "♠9", "either — it doesn't matter"],
      correctIndex: 1,
      explanation: "A high spot card (the ♠9) encourages — 'keep leading spades'.",
      scene: { kind: "holdings", suit: "S", rows: [{ label: "Partner leads", ranks: "A" }, { label: "You", ranks: "94" }] },
    },
  },
  // --- Counting the deal ---
  {
    key: "count-to-thirteen",
    stage: "counting",
    statement: "Every suit has 13 cards — count one suit and you know how it splits.",
    why: "You see your hand and dummy; add the cards played and simple subtraction places the rest. This is the whole basis of card reading.",
    check: {
      question: "You and dummy have 9 spades between you. The defenders started with…",
      options: ["4 spades", "3 spades", "5 spades"],
      correctIndex: 0,
      explanation: "13 − 9 = 4 spades held by the defence.",
    },
  },
  {
    key: "count-the-hcp",
    stage: "counting",
    statement: "Add the auction's points to your own; the rest are placed.",
    why: "If an opponent opened showing 12+ and you and dummy have 22, that opponent holds almost every missing honour — finesse accordingly.",
    check: {
      question: "RHO opened 1NT (15–17). You and dummy hold 23 HCP. The missing ♠Q is almost certainly…",
      options: ["With RHO", "With partner of RHO (LHO)", "Unknowable"],
      correctIndex: 0,
      explanation: "40 − 23 = 17 for the defence, and the 1NT bidder holds 15–17 of them — the queen sits with RHO.",
    },
  },
  {
    key: "count-shape-from-bidding",
    stage: "counting",
    statement: "A bid suit is at least four (usually five) cards — use it to picture the whole hand.",
    why: "Once you know one defender is 5-4 in two suits, they have only four cards in the other two. That often tells you exactly how to play a third suit.",
    check: {
      question: "LHO opened 1♠ and later bid hearts. LHO has shown at least…",
      options: ["9 cards in the majors — so at most 4 in the minors", "Nothing certain about shape", "A balanced hand"],
      correctIndex: 0,
      explanation: "Five spades and four hearts (at least) means at most four cards in clubs and diamonds combined.",
    },
  },
  {
    key: "count-tricks-not-cards",
    stage: "counting",
    statement: "As a defender, count declarer's tricks — when they reach the contract, do something.",
    why: "Passive defence is fine until declarer is about to have enough tricks. The moment the count says 'nine coming', you must break a new suit or grab your winners.",
    check: {
      question: "Defending 3NT, you can see declarer has 8 tricks and is working on a ninth. You should…",
      options: ["Keep playing safe", "Cash or set up your setting tricks now, before declarer gets the ninth", "Lead declarer's long suit for them"],
      correctIndex: 1,
      explanation: "When the count reaches the contract you must take (or establish) your tricks immediately.",
    },
  },
];

export const principleByKey = (key: string): Principle | undefined => PRINCIPLES.find((p) => p.key === key);
export const principlesForStage = (stageKey: string): Principle[] => PRINCIPLES.filter((p) => p.stage === stageKey);
