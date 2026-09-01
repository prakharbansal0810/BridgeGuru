/**
 * "Section zero" of Foundations — a plain-language glossary of the Bridge
 * lexicon a learner meets across the 25 reviewed concepts. Reference material,
 * not a graded concept: no quiz, no completion, always available.
 *
 * Not yet expert-reviewed. Keep definitions to one or two sentences, pitched at
 * someone who has never played. Groups are shown in this order.
 */

export interface GlossaryTerm {
  term: string;
  definition: string;
  /** Related terms worth reading next (must match another `term` exactly). */
  see?: string[];
}

export interface GlossaryGroup {
  group: string;
  /** One line under the group heading. */
  blurb?: string;
  terms: GlossaryTerm[];
}

export const FOUNDATION_GLOSSARY: GlossaryGroup[] = [
  {
    group: "The table, the cards, the deal",
    blurb: "Who sits where, and what you are dealt.",
    terms: [
      { term: "Bridge", definition: "A trick-taking card game for four players in two fixed partnerships, played with a standard 52-card pack. The partnership, not the individual, wins or loses." },
      { term: "Partnership (side)", definition: "The two players sitting opposite each other — North–South, or East–West — who score together and play as one unit.", see: ["Seat"] },
      { term: "Seat", definition: "One of the four places at the table, always named by compass point: North, East, South, West. Turns move clockwise." },
      { term: "Dealer", definition: "The player who deals the cards and makes the first call in the auction. The deal passes one seat clockwise each hand." },
      { term: "Hand", definition: "The 13 cards dealt to one player. Also used for one whole deal from shuffle to score (“the last hand”)." },
      { term: "Board", definition: "One deal. In duplicate the same 52 cards are pre-arranged in a tray and played at many tables so results can be compared.", see: ["Matchpoints", "IMPs"] },
      { term: "Suit", definition: "One of the four families of cards: spades ♠, hearts ♥, diamonds ♦, clubs ♣ — thirteen cards in each." },
      { term: "Major suit", definition: "Spades or hearts. A game in a major needs ten tricks and scores well, so partnerships look for a major-suit fit first.", see: ["Game", "Fit"] },
      { term: "Minor suit", definition: "Clubs or diamonds. A game in a minor needs eleven tricks, so partnerships often prefer no-trump instead.", see: ["No-trump"] },
      { term: "Rank", definition: "A card's order within its suit: ace (high), then king, queen, jack, ten, and so on down to the two." },
      { term: "Honour", definition: "An ace, king, queen, jack or ten — the cards that win tricks or help other cards win." },
      { term: "Spot card", definition: "A low card, nine or below, with little trick-taking power on its own — useful mainly for length and for signalling." },
      { term: "Vulnerability", definition: "A scoring state (“vulnerable” or “not vulnerable”) fixed by the board. It raises both the bonus for making a game and the penalty for going down." },
    ],
  },
  {
    group: "Tricks and the play",
    blurb: "How the 13 tricks are won after the auction.",
    terms: [
      { term: "Trick", definition: "Four cards, one played by each player in clockwise turn. The highest card wins it, and the winner leads to the next trick." },
      { term: "Lead", definition: "The first card played to a trick. The opening lead is the very first card of the whole play, made by the defender on declarer's left." },
      { term: "Follow suit", definition: "To play a card of the suit that was led. You must follow suit if you can; only when void may you play anything else." },
      { term: "Void", definition: "Holding no cards in a suit. A void lets you ruff (in a trump contract) or discard when that suit is led.", see: ["Ruff / ruffing", "Discard"] },
      { term: "Discard", definition: "To play a card of another suit when you cannot follow suit and do not trump — usually throwing away a loser.", see: ["Loser"] },
      { term: "Declarer", definition: "The player who plays both their own hand and the dummy and tries to make the contract — the member of the winning side who first named the final strain." },
      { term: "Dummy", definition: "Declarer's partner, whose hand is laid face-up after the opening lead and then played by declarer. The dummy player takes no further part." },
      { term: "Defender", definition: "Either opponent of declarer. The defenders keep their hands hidden and try to defeat the contract." },
      { term: "Winner", definition: "A card certain to take a trick — a top honour, or a long card once the suit has been established." },
      { term: "Loser", definition: "A card that must lose a trick to the opponents unless something is done about it: ruffed, discarded, or a finesse taken.", see: ["Ruff / ruffing", "Finesse"] },
    ],
  },
  {
    group: "Trumps",
    blurb: "The suit named in a suit contract, and what it lets you do.",
    terms: [
      { term: "Trump suit", definition: "In a suit contract, the suit named in the final bid. Any trump beats any card of a plain suit." },
      { term: "Trump", definition: "A card of the trump suit; also, to play one when you are void in the suit that was led." },
      { term: "Ruff / ruffing", definition: "Playing a trump because you hold no card of the suit led. A ruff wins the trick unless someone over-ruffs.", see: ["Void", "Over-ruff"] },
      { term: "Over-ruff", definition: "To ruff with a higher trump than one already played to the trick, taking it away from the first ruffer." },
      { term: "Draw trumps", definition: "To lead trumps over and over until the opponents have none left, so they can no longer ruff your winners." },
      { term: "Fit", definition: "Eight or more cards in one suit between the two partners' hands — enough to make that suit trump and keep control." },
    ],
  },
  {
    group: "No-trump",
    terms: [
      { term: "No-trump (NT)", definition: "A contract with no trump suit. The highest card of the suit led always wins, so tricks come only from high cards and long suits." },
    ],
  },
  {
    group: "The auction (bidding)",
    blurb: "The opening phase, where each side describes its hands and the contract is settled.",
    terms: [
      { term: "Auction (bidding)", definition: "The phase before the play in which players take turns making calls to describe their hands and agree the contract." },
      { term: "Call", definition: "Any turn in the auction: a bid, a pass, a double, or a redouble." },
      { term: "Bid", definition: "A call naming a number of tricks above six and a strain — “1♥” offers to win seven tricks with hearts as trump. Each bid must be higher than the last." },
      { term: "Pass", definition: "A call that declines to bid for now. Three passes after a bid end the auction; four passes to start mean the hand is thrown in.", see: ["Passed out"] },
      { term: "Contract", definition: "The final bid: the strain that will be played and the number of tricks the declaring side must win." },
      { term: "Level", definition: "The number in a bid, 1 to 7. Add six for the trick target: 4♠ needs 6 + 4 = ten tricks." },
      { term: "Strain (denomination)", definition: "What a bid proposes as trump: ♣, ♦, ♥, ♠, or no-trump." },
      { term: "Part-score", definition: "A contract below game level, worth only modest points." },
      { term: "Game", definition: "A contract big enough to earn the large game bonus: 3NT, 4♥ or 4♠, or 5♣ or 5♦." },
      { term: "Slam", definition: "A contract to win twelve tricks (small slam, six-level) or all thirteen (grand slam, seven-level), with large bonuses." },
      { term: "Opener", definition: "The player who makes the first bid of the auction." },
      { term: "Responder", definition: "The opener's partner, replying to the opening bid." },
      { term: "Opening bid", definition: "The first bid of the auction — typically about 12 or more points, describing strength and usually the longest suit." },
      { term: "Response", definition: "Responder's first bid: a raise, a new suit, a no-trump bid, or a pass." },
      { term: "Raise", definition: "Bidding more of a suit partner has already shown, promising support (a fit) and some values.", see: ["Fit"] },
      { term: "Rebid", definition: "A player's second bid, refining the picture their first bid painted." },
      { term: "Overcall", definition: "A bid made after an opponent has opened. It shows a long, strong suit and needs less than a full opening hand." },
      { term: "Double", definition: "A call over an opponent's bid. For penalty it says “I expect this to fail”; a low-level takeout double instead asks partner to name a suit." },
      { term: "Redouble", definition: "A call over a double, most often “we still make this” — raising the stakes again." },
      { term: "Passed out", definition: "When the first four calls are all passes: there is no contract and the cards are re-dealt." },
    ],
  },
  {
    group: "Evaluating a hand",
    blurb: "Deciding how much your thirteen cards are worth.",
    terms: [
      { term: "High-card points (HCP)", definition: "A hand's strength on the 4-3-2-1 scale: ace 4, king 3, queen 2, jack 1. The pack holds 40, so an average hand is 10." },
      { term: "Balanced", definition: "A hand with no void, no singleton and at most one doubleton — the shape suited to no-trump." },
      { term: "Distribution (shape)", definition: "How a hand's thirteen cards split between the suits, written longest-first, e.g. 5-3-3-2." },
      { term: "Singleton", definition: "Exactly one card in a suit." },
      { term: "Doubleton", definition: "Exactly two cards in a suit." },
      { term: "Long suit", definition: "Five or more cards in one suit — a source of extra tricks once the opponents' cards in it are gone.", see: ["Establish (develop)"] },
    ],
  },
  {
    group: "Declarer technique",
    blurb: "How declarer turns a plan into the tricks the contract needs.",
    terms: [
      { term: "Entry", definition: "A card that lets you win a trick in a particular hand, so you can then lead from that hand. Entries must be counted and protected." },
      { term: "Establish (develop)", definition: "To turn a suit into winners — by knocking out the opponents' high cards, or by running them out of the suit." },
      { term: "Finesse", definition: "An attempt to win a trick with a card that is not the highest one out, by playing after the opponent who holds the missing honour. Classic case: lead toward A-Q and put in the queen, hoping the king lies to your left." },
      { term: "Hold-up", definition: "Choosing not to win a trick with a sure winner, to cut the link between the two defenders' hands." },
      { term: "Timing", definition: "Doing things in the right order — usually developing your extra tricks before the opponents can develop theirs." },
      { term: "Safety play", definition: "Handling a suit in the way most certain to bring the contract home, even at the cost of a likely overtrick." },
      { term: "Double-dummy", definition: "Analysis or play with all four hands visible — the “perfect play” benchmark BridgeGuru scores you against.", see: ["Par"] },
    ],
  },
  {
    group: "Defence and signals",
    blurb: "How the defenders cooperate without seeing each other's cards.",
    terms: [
      { term: "Signal", definition: "A card a defender plays to tell partner something, not to win the trick. Its meaning depends on the partnership's agreements." },
      { term: "Attitude signal", definition: "A high spot card to encourage partner's suit, a low one to discourage it." },
      { term: "Count signal", definition: "A card that tells partner whether you hold an odd or even number of cards in the suit." },
      { term: "Suit-preference signal", definition: "A card that points partner to which other suit to switch to." },
      { term: "Second hand low", definition: "A guideline: the second player to a trick usually plays a low card and waits." },
      { term: "Third hand high", definition: "A guideline: the third player to a trick usually plays their highest card to try to win it for the defence." },
    ],
  },
  {
    group: "Scoring",
    blurb: "How a result becomes points.",
    terms: [
      { term: "Overtrick", definition: "A trick won by declarer beyond what the contract required." },
      { term: "Undertrick", definition: "A trick by which declarer fell short of the contract." },
      { term: "Made", definition: "Declarer won at least as many tricks as the contract required." },
      { term: "Set (defeated, “down”)", definition: "Declarer fell short; the defenders score instead." },
      { term: "Matchpoints", definition: "Pairs scoring: your result on each board is compared with every other pair who held your cards, and every board counts the same." },
      { term: "IMPs", definition: "Teams scoring: the raw point difference on a board converts to International Match Points on a compressing scale, so bidding a game or slam dwarfs an overtrick." },
      { term: "Par", definition: "The result with best play by both sides — the yardstick a double-dummy analysis measures you against." },
    ],
  },
  {
    group: "Systems and conventions",
    blurb: "The agreed language a partnership bids in.",
    terms: [
      { term: "System", definition: "A partnership's agreed set of meanings for bids — what each call promises about strength and shape." },
      { term: "Natural bid", definition: "A bid that means roughly what it says: this suit, this many cards, about this much strength." },
      { term: "Convention", definition: "A call given an artificial, agreed meaning unrelated to the suit named, to ask or show something natural bidding cannot." },
      { term: "Stayman", definition: "A 2♣ response to a 1NT opening that asks “do you hold a four-card major?”." },
      { term: "Transfer", definition: "A bid that tells partner to bid the next suit up, so the stronger hand becomes declarer and stays hidden from the opening lead." },
      { term: "Blackwood", definition: "A 4NT bid that asks partner how many aces they hold, on the way to deciding a slam." },
    ],
  },
];

export const GLOSSARY_TERM_COUNT = FOUNDATION_GLOSSARY.reduce((n, g) => n + g.terms.length, 0);
