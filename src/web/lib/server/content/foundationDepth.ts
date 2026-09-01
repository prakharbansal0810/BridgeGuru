import "server-only";
import type { FoundationQuestion, FoundationSnippet } from "./foundations";

// Deeper teaching content for each foundation concept: a few substantive
// passages to read ("assimilate first"), then a multi-question quiz. Kept in
// its own file so the big authored blob stays reviewable and can't break the
// dense concept array in foundations.ts. Keyed by concept `id`.
//
// NOT YET EXPERT-REVIEWED. The parent concepts' explanation/example/
// misconception are reviewed; these expansions were authored 2026-08-30 and
// are flagged in /admin/content-review for two trusted players to walk
// before pilot.

export interface ConceptDepth {
  snippets: FoundationSnippet[];
  quiz: FoundationQuestion[];
}

const s = (id: string, heading: string, body: string): FoundationSnippet => ({ id, heading, body });

export const FOUNDATION_DEPTH: Record<string, ConceptDepth> = {
  // ---------------------------------------------------------------- beginner
  "partnership-objective": {
    snippets: [
      s("seating", "Where everyone sits", "Four players sit at a table in fixed compass positions: North, East, South, West. North and South are one partnership; East and West are the other. Partners always sit opposite each other, so an opponent is always on your left and another on your right. Turns move clockwise — after West it is North's turn again.\n\nThroughout a deal you will hear seats named by direction, never by who the person is. \"Declarer is South\", \"the lead comes from West\" — the compass is the language of the game."),
      s("one-hand", "Two hands, one plan", "Your 13 cards and your partner's 13 cards are hidden from each other, and you may never show them or talk about them. Everything you tell partner has to be said through the legal moves of the game — the calls you make in the auction and the cards you play. That constraint is the whole craft of bridge: a small vocabulary, used precisely, so that two hidden hands can act as one.\n\nBecause of this, a good bridge player is always asking \"what does this tell my partner?\" and \"what has my partner just told me?\" — not only \"what do I want to do?\""),
      s("scoring-sides", "You score as a side", "The result of a deal is scored for a partnership, not a person. If North–South bid and make their contract, both North and South get the same plus score; East and West share the same minus. You win or lose together, every hand. This is why bridge rewards helping partner over showing off: a brilliant play that leaves partner guessing often scores worse than a plain one that keeps partner informed."),
    ],
    quiz: [
      { question: "You are sitting South. Who is your partner?", options: ["North", "East", "West"], correctIndex: 0, explanation: "Partners sit opposite each other. South's partner is North; East and West are the opponents." },
      { question: "How are you allowed to tell your partner about your hand?", options: ["By quietly describing it between hands", "Only through your legal calls and card plays", "By showing them a few cards"], correctIndex: 1, explanation: "The only channel to partner is the calls you make and the cards you play. Any other communication is illegal." },
      { question: "North–South make their contract. Who gets the plus score?", options: ["Only the player who was declarer", "Both North and South", "Whichever of North/South took more tricks"], correctIndex: 1, explanation: "A deal is scored for the side. The whole partnership shares the plus (or the minus)." },
      { question: "After West has called or played, whose turn is next?", options: ["North", "South", "East"], correctIndex: 0, explanation: "Play and bidding move clockwise: N, E, S, W, then back to N." },
    ],
  },

  "cards-deal": {
    snippets: [
      s("the-deck", "The deck and the deal", "A bridge deck is an ordinary 52-card pack: four suits — spades ♠, hearts ♥, diamonds ♦, clubs ♣ — of thirteen cards each. One player deals the whole pack out one card at a time, clockwise, so every player ends with exactly 13 cards. There are no jokers and nothing is left in the middle.\n\nBecause all 52 cards are always in play, you can always account for a suit: if you can see nine spades between your hand and dummy, the other four are split somewhere between the two opponents."),
      s("rank-order", "Card rank within a suit", "Within a suit the ace is highest, then king, queen, jack, ten, and down through the numbers to the two. The jack is sometimes written J and the ten as T. When two cards of the same suit are played to a trick, the higher rank wins — the ♠K beats the ♠9, and the ♥A beats everything in hearts.\n\nSuits do not out-rank each other during ordinary play. A club does not beat a heart just because of the suit; it only matters which suit was led and, later, whether a trump suit exists."),
      s("sorting", "Sorting your hand", "The first thing to do with a new hand is sort it: group the four suits together and put each suit in rank order, high to low. Most players alternate colours — say ♠ ♥ ♠… no — they arrange black-red-black-red so two red or two black suits are never adjacent, which prevents playing from the wrong suit by mistake.\n\nA sorted hand also lets you count shape at a glance: \"5-3-3-2\" means five cards in one suit, three in two others, and a doubleton. Shape drives a lot of bidding and play decisions."),
    ],
    quiz: [
      { question: "How many cards does each player receive?", options: ["13", "12", "16"], correctIndex: 0, explanation: "All 52 cards are dealt out clockwise, so each of the four players gets 13." },
      { question: "Which is the highest card in a suit?", options: ["The king", "The ace", "The ten"], correctIndex: 1, explanation: "Ace is high in bridge, then K, Q, J, 10, and so on down to the 2." },
      { question: "A heart is led; you play the ♣A. What happens?", options: ["Your ♣A wins — the ace is highest", "The trick is void and replayed", "Your ♣A cannot win the trick"], correctIndex: 2, explanation: "The ♣A is not a heart, so it cannot win a trick where hearts were led (unless clubs were trump — a later topic)." },
      { question: "You and dummy hold nine diamonds between you. How many do the opponents hold?", options: ["Three", "Four", "Five"], correctIndex: 1, explanation: "13 diamonds exist; 13 − 9 = 4 are with the defenders." },
    ],
  },

  "tricks-following": {
    snippets: [
      s("what-a-trick-is", "What a trick is", "A trick is four cards, one from each player in clockwise order. Whoever plays the first card \"leads\" to the trick and chooses the suit. The other three must follow that suit if they can. When all four cards are down, one of them wins the trick, and the winner leads to the next one.\n\nThirteen tricks are played on every deal — 13 cards each, four cards a trick. Keeping a running count of tricks won by each side is a basic habit."),
      s("follow-suit", "The must-follow rule", "If a spade is led and you hold any spade, you must play a spade — your choice of which one, but it must be a spade. Only when you are void (hold none of the led suit) may you play something else: a card of another suit (a discard) or, if a trump suit exists, a trump.\n\nRevoking — failing to follow suit when you could have — is the most common rules infraction and carries a trick penalty. Glance at the led suit before you play."),
      s("who-wins", "Who wins the trick", "With no trump suit, the highest card of the suit that was led wins — other suits are simply thrown away and cannot win. If a trump suit exists and someone who was void plays a trump, the highest trump wins instead, no matter how high the cards in the led suit were. A trump beats any number of aces in a side suit.\n\nSo the ranking to keep in mind is: highest trump if any trumps are played, otherwise highest card of the led suit."),
    ],
    quiz: [
      { question: "Hearts are led and you hold two hearts and three clubs. What must you do?", options: ["Play a club if you prefer", "Play one of your hearts", "Play any card you like"], correctIndex: 1, explanation: "You hold the led suit, so you must follow with a heart. Which heart is up to you." },
      { question: "No trumps. ♦4, ♦J, ♦K, ♦2 are played. Who wins?", options: ["The ♦K", "The ♦J", "The ♦4 (led first)"], correctIndex: 0, explanation: "Highest card of the suit led wins when there are no trumps — the ♦K." },
      { question: "Spades are trump. A heart is led; the last player is void in hearts and plays the ♠2. The others followed with ♥A, ♥K, ♥Q. Who wins?", options: ["The ♥A", "The ♠2", "The ♥Q, as the last heart played"], correctIndex: 1, explanation: "A trump played by a void player beats every card in the led suit, however high — the ♠2 wins." },
      { question: "How many tricks are played on one deal?", options: ["12", "13", "It varies with the contract"], correctIndex: 1, explanation: "13 cards each, four to a trick — always 13 tricks." },
    ],
  },

  "auction-contract": {
    snippets: [
      s("bid-to-target", "A bid names a target", "Before anyone plays a card, the four players bid. A bid has a level (1–7) and a strain (♣, ♦, ♥, ♠ or no-trump). The level plus six is the number of tricks that side is contracting to win. So 1♠ undertakes to win 7 tricks (6 + 1) with spades as trump; 3NT undertakes 9 tricks (6 + 3) with no trump suit; 6♥ undertakes 12.\n\nThe six \"free\" tricks are called the book. You are really bidding about the tricks beyond the book."),
      s("strain", "Trump or no-trump", "If the final contract is in a suit, that suit is trump for the whole deal — a player void in the led suit can win the trick by playing a trump. If the final contract is no-trump, there is no trump suit: the highest card of the suit led always wins, and length in a long suit is the way to make extra tricks.\n\nChoosing the strain is a big part of bidding: an eight-card trump fit usually plays a trick or two better than no-trump, but with no fit and stoppers everywhere, no-trump is often right."),
      s("roles", "Declarer, dummy, defenders", "The side that wins the auction has a declarer and a dummy. Declarer is whichever of the two partners first named the final strain for that side; declarer plays both their own hand and, after the opening lead, the dummy's — which is placed face-up on the table for everyone to see. The dummy player does nothing during the play. The other two players are the defenders, and their hands stay hidden.\n\nSo one person controls 26 cards, and two people defend with 13 hidden each plus the sight of dummy."),
    ],
    quiz: [
      { question: "How many tricks must the declaring side win in a contract of 4♥?", options: ["Ten", "Four", "Thirteen"], correctIndex: 0, explanation: "Level four means 6 + 4 = 10 tricks, with hearts as trump." },
      { question: "In a no-trump contract, how do you win a trick?", options: ["By playing any high card", "With the highest card of the suit that was led", "By playing a card of a different suit"], correctIndex: 1, explanation: "No-trump means no trump suit — the highest card of the led suit always wins." },
      { question: "Which player becomes dummy?", options: ["The stronger hand of the declaring side", "Whoever the opponents choose", "The partner of whoever first bid the final strain for that side"], correctIndex: 2, explanation: "Declarer is the partner who first named the final strain; the other partner is dummy." },
      { question: "How many hands does declarer play during the deal?", options: ["Just their own", "Their own and dummy's — 26 cards", "All four"], correctIndex: 1, explanation: "Declarer plays their own hand and the exposed dummy. The defenders play the other two hands." },
    ],
  },

  "auction-flow": {
    snippets: [
      s("who-deals", "Who deals, and how it moves", "The dealer is simply the player whose turn it is to start the auction — it is not a choice. At a casual table the right to deal, and so to make the first call, passes one seat clockwise after every hand, so over a session everyone deals equally often.\n\nIn duplicate bridge the cards are dealt once into numbered boards, and each board carries its own dealer, running North, East, South, West and repeating: Board 1 North, Board 2 East, Board 3 South, Board 4 West, Board 5 North again, and so on. Because the board decides, the same deal is always bid from the same starting seat wherever it is played — even if you have just moved to a new table."),
      s("turn-order", "Whose turn, and the three calls", "The dealer calls first, then each player clockwise. On your turn you make exactly one call: a bid (a level-and-strain, like 2♦), a pass, or — over an opponent's bid — a double or a redouble. Pass just means \"nothing to add right now\"; it does not end your involvement, and you can bid on a later round.\n\nEveryone gets a turn every round, so the auction can go around the table several times before it settles."),
      s("legal-bids", "Each bid must be higher", "A new bid must be higher than the last bid. Higher means either a greater level, or the same level in a higher-ranking strain. The strain order, low to high, is ♣, ♦, ♥, ♠, NT. So over 1♥ you may bid 1♠ or 1NT (same level, higher strain) or anything at the 2 level or above; you may not bid 1♦.\n\nDouble and redouble are calls, not bids — they don't have to be \"higher\", and a later bid wipes the double away."),
      s("ending", "How the auction ends", "The auction ends when a call is followed by three passes in a row. If everyone passes at their first turn (four passes), the deal is thrown in and re-dealt. Otherwise the last bid becomes the contract. Declarer is the player on the winning side who first mentioned that strain — not necessarily the one who made the final bid.\n\nExample: 1♥ (South) – Pass – 2♥ (North) – Pass – Pass – Pass. The contract is 2♥ and South, who bid hearts first for the side, is declarer."),
    ],
    quiz: [
      { question: "It is your turn and you have nothing to show. What do you call?", options: ["Pass", "You must make a bid", "You skip your turn"], correctIndex: 0, explanation: "Pass is a legal call meaning \"nothing to add now\". You may still bid on a later round." },
      { question: "The last bid was 1♥. Which of these is a legal next bid?", options: ["1♦", "1♠", "1♣"], correctIndex: 1, explanation: "1♠ is the same level in a higher-ranking strain (♣<♦<♥<♠<NT), so it is legal. 1♦ and 1♣ are lower." },
      { question: "What ends the auction?", options: ["Any pass", "Two passes in a row", "A bid followed by three passes"], correctIndex: 2, explanation: "Three consecutive passes after a bid end it. (Four passes to start means a re-deal.)" },
      { question: "1♠ (West) – Pass – 2♠ (East) – Pass – Pass – Pass. Who is declarer?", options: ["East, who made the last bid", "West, who bid spades first for the side", "Whichever East–West player is stronger"], correctIndex: 1, explanation: "Declarer is the partner who first named the final strain — West bid spades first." },
      { question: "In a duplicate game you sit down to Board 7. Who deals?", options: ["Whoever dealt at your table in the previous round", "Always North", "South — boards cycle N, E, S, W by number, and 7 lands on South"], correctIndex: 2, explanation: "Board dealers run N (1, 5…), E (2, 6…), S (3, 7…), W (4, 8…). Board 7 is dealt by whoever is sitting South." },
    ],
  },

  "scoring-orientation": {
    snippets: [
      s("make-or-break", "Making, and going down", "At its simplest: if declarer wins at least the contracted number of tricks, the contract is \"made\" and the declaring side scores. If declarer falls short, the contract is \"defeated\" or goes \"down\", and the defenders score a penalty. Overtricks (extra tricks beyond the contract) earn a little more for declarer; undertricks (the shortfall) are what the penalty is counted in.\n\nThe headline question after every deal is just: did they make it, and by how much?"),
      s("game-bonus", "Why game contracts matter", "The scoring pays a large bonus for bidding and making a \"game\" — a contract worth enough trick points on its own, which in practice means 3NT, 4♥, 4♠, 5♣ or 5♦. A partnership with the values for game is strongly motivated to bid all the way there rather than stop in a comfortable part-score, because the bonus dwarfs the extra risk.\n\nSlams (6-level, all but one trick) and grand slams (7-level, every trick) pay bigger bonuses again, but need near-certainty."),
      s("vulnerability", "Vulnerability, in one line", "Each side is either \"vulnerable\" or \"non-vulnerable\" on a given deal. It is fixed by the deal — in duplicate, by the board number on a cycle that repeats every 16 boards — and never chosen. Vulnerable, your game and slam bonuses are bigger, but so are the penalties when you go down; it raises the stakes both ways. It never changes who deals, who bids first, or how the cards are played — only the score. Beginners can note it and move on; it mostly affects how hard you compete and whether a sacrifice is worth it."),
    ],
    quiz: [
      { question: "Declarer needs 9 tricks in 3NT and takes 8. What is the result?", options: ["Made with no overtricks", "Contract defeated — the defenders score", "A tie, replayed"], correctIndex: 1, explanation: "Falling one trick short means the contract goes down one and the defence scores the penalty." },
      { question: "Which of these is a game contract?", options: ["2♠", "3NT", "3♦"], correctIndex: 1, explanation: "3NT is nine tricks and earns the game bonus. 2♠ and 3♦ are part-scores." },
      { question: "Why do partnerships push to bid game when they have the values?", options: ["Overtricks are worth more in game", "The game bonus is large — much bigger than the extra risk", "Part-scores cannot be doubled"], correctIndex: 1, explanation: "The scoring rewards bidding and making game with a big bonus, so it is worth stretching for." },
      { question: "You are vulnerable. Compared with non-vulnerable, your…", options: ["bonuses are bigger and your penalties are bigger", "bonuses are smaller", "penalties are smaller"], correctIndex: 0, explanation: "Vulnerability raises the stakes both ways — bigger game/slam bonuses, bigger penalties for going down." },
      { question: "What does vulnerability on a deal affect?", options: ["Who deals and bids first", "How the cards must be played", "The size of the bonuses and penalties, and nothing else"], correctIndex: 2, explanation: "Vulnerability is purely a scoring multiplier; it never touches the auction order or the play." },
    ],
  },

  "game-slam-targets": {
    snippets: [
      s("the-ladder", "The reward ladder", "Contracts are graded by how much they score. A part-score is a low contract worth modest points — 1NT, 2♥, 3♣ and the like. A game is a contract big enough to earn the game bonus. A small slam is a six-level contract (twelve tricks); a grand slam is seven-level (all thirteen). Each rung up pays a much bigger bonus, so bidding accurately to the right rung is where a lot of the score is won or lost."),
      s("game-numbers", "The game contracts, by trick count", "Because the game bonus needs enough trick points, the game contracts are: 3NT — nine tricks; 4♥ or 4♠ — ten tricks; 5♣ or 5♦ — eleven tricks. Notice the majors (♥ ♠) reach game a level lower than the minors (♣ ♦), which is why partnerships hunt hard for a major-suit fit: 4♠ needs only ten tricks where 5♣ needs eleven.\n\n2♠ or 4♦ are not games — they are part-scores that happen to be at those levels."),
      s("when-to-go", "Roughly when to bid what", "As a rule of thumb with a trump fit: around 25–26 combined high-card points is enough to try for game, and roughly 33 for a small slam, 37 for a grand. These are starting numbers, not laws — shape, fit and controls push the real figure up or down — but they anchor the decisions. Below game values, settle in the cheapest safe part-score; do not bid a game you are unlikely to make, because a failed game loses points."),
    ],
    quiz: [
      { question: "How many tricks does 4♠ require?", options: ["Ten", "Four", "Eleven"], correctIndex: 0, explanation: "Level four: 6 + 4 = 10 tricks, spades trump. It is a game contract." },
      { question: "Which is a game, and which is a part-score: 5♦ vs 4♦?", options: ["Both are games", "5♦ is game; 4♦ is a part-score", "4♦ is game; 5♦ is a part-score"], correctIndex: 1, explanation: "Game in a minor needs the 5-level (11 tricks). 4♦ falls short of the game bonus." },
      { question: "Why do partnerships prize a major-suit fit?", options: ["Majors score more per trick than notrump", "Majors can always be bid to slam", "Game in a major (4♥/4♠, ten tricks) is a level cheaper than game in a minor (eleven tricks)"], correctIndex: 2, explanation: "4♠ needs ten tricks; 5♣ needs eleven. The major reaches game more easily." },
      { question: "About how many combined high-card points suggest trying for game with a fit?", options: ["About 20", "About 25–26", "About 33"], correctIndex: 1, explanation: "Roughly 25–26 for game, ~33 for a small slam. Shape and fit adjust it." },
    ],
  },

  "duplicate-scoring": {
    snippets: [
      s("why-compare", "Your score is a comparison", "In duplicate bridge the same deal is played at many tables, so your raw result on a board — +620, −100 — means nothing on its own. It is judged against what everyone else did with your cards. How that comparison is turned into a score is the \"scoring form\", and it changes what you should bid and play for."),
      s("matchpoints", "Matchpoints: every board equal", "In pairs events scored by matchpoints, your result on each board is compared with every other pair who held your cards. You get a matchpoint for each pair you beat, half for a tie, nothing for those who beat you; total them and divide by the number available for your percentage. Every board counts the same, so a 20-point part-score swing is worth exactly as much as a slam. Overtricks, cheap sacrifices and thin doubles all matter — being right beats being right big."),
      s("imps-vp", "IMPs and Victory Points: swings matter", "In teams, your table's score is netted against the other table (where your teammates held the opposing cards) and converted to IMPs on a compressing scale — roughly 20 points ≈ 1 IMP, 400 ≈ 9, 1100 ≈ 15, capped at 24. Because the scale compresses, one overtrick barely registers while bidding or missing a game is decisive: you bid close vulnerable games and take safety plays that cost an overtrick to protect the contract. Victory Points then convert a whole match's IMP margin onto a small scale (often 0–20) for the standings."),
    ],
    quiz: [
      { question: "Playing matchpoints, every pair reaches 3NT. You make ten tricks; most make nine. That overtrick is…", options: ["a top on the board", "worth almost nothing", "only useful if you are vulnerable"], correctIndex: 0, explanation: "At matchpoints every board is equal and you are compared trick-for-trick — beating the field by an overtrick is a top." },
      { question: "Playing IMPs in 4♠ you can take a safe line that concedes a likely overtrick, or a risky line that might gain it but sometimes fails. You should usually…", options: ["take the risky line — overtricks win matches", "take the safe line — making the game matters far more than one overtrick", "it makes no difference at IMPs"], correctIndex: 1, explanation: "On the compressing IMP scale an overtrick is ~1 IMP but going down in a game is a double-digit loss. Protect the contract." },
      { question: "Why is your raw board score (e.g. +620) not the whole story in duplicate?", options: ["Raw scores are always rounded", "Only the auction is scored, not the play", "It is compared with everyone else who held your cards"], correctIndex: 2, explanation: "Duplicate scoring is a comparison — matchpoints or IMPs against the other tables' results on the same deal." },
      { question: "Victory Points are used to…", options: ["replace matchpoints in pairs events", "convert a whole match's net IMP margin onto a small scale for the standings", "score individual overtricks"], correctIndex: 1, explanation: "VPs compress a match's IMP result (e.g. onto 0–20) so a big win and a small win aren't miles apart in the table." },
    ],
  },

  "opening-leads": {
    snippets: [
      s("blind-choice", "A choice made blind", "The defender on declarer's left leads to the first trick before dummy is shown. So the opening lead is a blind choice, guided only by the auction and your own hand. It is the single most important card the defence plays — a good lead can beat a contract that no later defence could, and a poor one can hand declarer a trick they could never have won for themselves."),
      s("nt-vs-suit", "Notrump vs a suit contract", "Against no-trump, length is king: lead your longest, strongest suit to set up small cards as winners once the opponents' high cards are gone. The standard card is the fourth-highest of that suit. Against a suit contract, that plan is slower and declarer can ruff, so more aggressive or safe leads come into play — a singleton (hoping for a ruff), an unsupported ace, or a passive trump.\n\nAnd if your partner bid a suit during the auction, leading it is usually right in either case."),
      s("honour-sequences", "Leading from honours", "From a run of touching honours — K-Q-J, Q-J-10, J-10-9 — lead the top card. It cannot cost, because the honours are equals, and it tells partner you hold the ones just below. From three or more small cards with no honour, lead high (\"top of nothing\") or the agreed spot; from a suit headed by a single honour, usually lead low. Never lead an unsupported honour like a lone king into the unknown — you may crash it under the ace."),
    ],
    quiz: [
      { question: "Against 3NT with no auction clue, you hold ♦Q J 10 4. Which card do you lead?", options: ["♦Q", "♦4", "♦10"], correctIndex: 0, explanation: "From a touching honour sequence, lead the top — the queen. It can't cost and it locates the J and 10 for partner." },
      { question: "Against 3NT, no clue from the auction, you hold ♣K J 8 6 3. Lead?", options: ["♣K", "♣3", "♣8"], correctIndex: 1, explanation: "Against notrump, fourth-highest of your longest, strongest suit — the ♣3." },
      { question: "Your partner overcalled hearts during the auction. On lead against 4♠, you should strongly consider…", options: ["leading a trump", "leading your shortest suit", "leading partner's hearts"], correctIndex: 2, explanation: "Partner told you what they want led. Leading partner's suit is usually right." },
      { question: "Why is the opening lead so important?", options: ["It is the only card the defence chooses", "It is made before dummy appears and can be worth a trick no later defence could get", "It always wins the first trick"], correctIndex: 1, explanation: "It's a blind choice that sets the defence's whole plan; a good or bad lead can decide the contract." },
    ],
  },

  // ---------------------------------------------------------------- improver
  "hand-evaluation": {
    snippets: [
      s("hcp", "High-card points: the common language", "The standard count assigns 4 for an ace, 3 for a king, 2 for a queen, 1 for a jack — 40 in the whole pack, 10 per suit on average. It is a rough shorthand for a hand's raw high-card strength and it is the number partnerships trade in the auction (\"1NT shows 15–17\"). But it is only a starting point: two 12-counts can play very differently."),
      s("shape", "Shape changes everything", "Distribution — how the 13 cards divide among the suits — often matters as much as points. A flat 4-3-3-3 twelve-count has no ruffing value and no long suit to develop; a 6-4-2-1 twelve-count with a good six-card suit will take far more tricks in the right contract. Long suits generate extra tricks once established; short suits generate ruffs when there is a trump fit. When you support partner's suit you can add points for shortages (a void, a singleton, a doubleton) because they will produce ruffs."),
      s("fit-and-controls", "Fit and controls for the big hands", "As the auction climbs toward slam, raw points give way to two other questions. Fit: do we have a trump suit we control, so the opponents cannot cash winners or score ruffs? Controls: do we hold the aces and kings — the first-round and second-round stoppers — to stop the defence taking the first two tricks in a suit? A 33-point hand with two aces missing has no business in a slam; a 30-point hand with every control and a running suit might."),
    ],
    quiz: [
      { question: "How many high-card points are in the whole deck?", options: ["40", "30", "52"], correctIndex: 0, explanation: "A=4, K=3, Q=2, J=1, times four suits = 40." },
      { question: "Two hands both have 12 HCP: one is 4-3-3-3, the other is 6-4-2-1 with a strong six-card suit. Are they equally good?", options: ["Yes — same point count", "No — the shapely hand will usually take more tricks", "No — the flat hand is always better"], correctIndex: 1, explanation: "Distribution matters. A long suit and ruffing values make the 6-4-2-1 hand worth more in the right contract." },
      { question: "You have four-card support for partner's spades and a singleton club. When valuing your hand for the raise, you should…", options: ["ignore the singleton", "subtract points for the shortage", "add points for the shortage — it will give ruffs"], correctIndex: 2, explanation: "With a trump fit, short suits are an asset: they produce ruffs, so you add distributional points." },
      { question: "Approaching slam, what matters as much as points?", options: ["Having the most jacks", "A controlled trump fit and holding the key aces/kings (controls)", "A balanced hand"], correctIndex: 1, explanation: "Slam decisions hinge on fit and controls — you cannot bid a slam off the first two tricks in a suit." },
    ],
  },

  "opening-bids": {
    snippets: [
      s("what-it-promises", "What an opening bid says", "An opening bid begins the description of your hand to partner within your agreed system. Broadly, opening at the one level shows roughly 12+ points (or a good 11 with useful shape) and enough of a suit to want to name it, or a balanced hand in your notrump range. You are not predicting the final contract — you are starting a conversation, and partner will reply based on what your opening promised."),
      s("suit-or-notrump", "Choosing suit or notrump", "With a balanced hand (no void, no singleton, at most one doubleton) in your 1NT range, open 1NT — it shows shape and strength in one bid. Otherwise open your longest suit; with two five-card suits open the higher-ranking first, and with two four-card suits use your system's rule (commonly the lower minor). Opening a suit and then rebidding notrump shows a different, unbalanced hand from a direct 1NT."),
      s("borderline", "Borderline hands: the Rule of 20", "For a hand on the edge of an opening bid, a common test is the Rule of 20: add your high-card points to the lengths of your two longest suits; if the total reaches 20, open. It rewards shape — a 5-5 eleven-count (11 + 5 + 5 = 21) opens, a flat eleven-count (11 + 4 + 3 = 18) passes. Third and fourth seat allow lighter, more tactical openings because partner has already limited their hand by passing."),
    ],
    quiz: [
      { question: "You hold a balanced 16-count in a partnership playing a 15–17 1NT. Best opening?", options: ["1 of a minor, planning to rebid notrump", "1NT", "Pass"], correctIndex: 1, explanation: "Balanced and in range — 1NT describes the whole hand in one bid." },
      { question: "♠A Q 10 6 4 ♥K J 9 7 3 ♦5 ♣8 2 — 10 HCP. Rule of 20?", options: ["10 + 5 + 5 = 20 — open", "10 is too few — pass", "Open only in first seat"], correctIndex: 0, explanation: "10 HCP + 5 + 5 in the two longest suits = 20. Open 1♠, planning to bid hearts next." },
      { question: "With ♠K J 7 5 ♥A Q 9 8 4 2 ♦3 ♣K 6 you open…", options: ["1♠", "1♥", "1NT"], correctIndex: 1, explanation: "Open your longest suit — six hearts. You can show the spades later." },
      { question: "An opening bid is…", options: ["a prediction of the final contract", "the start of a description of your hand within your system", "always exactly 13 points"], correctIndex: 1, explanation: "It begins the conversation; partner replies based on what the opening promised." },
    ],
  },

  "systems-conventions": {
    snippets: [
      s("system", "A bidding system is a shared language", "A system is your partnership's agreed set of meanings for calls — what each bid promises about strength and shape. \"Natural\" bidding, where a bid simply shows the suit named, is the backbone, but the auction is a narrow channel: only 35 bids, each higher than the last, so natural bidding alone cannot ask every question a partnership needs answered."),
      s("convention", "A convention fills a gap", "A convention is a call both partners have agreed to give an artificial meaning, unrelated to the suit named, in exchange for a natural meaning they will rarely miss. Stayman — 2♣ over 1NT — asks \"do you have a four-card major?\", which matters far more than being able to play in 2♣. Jacoby transfers make the strong hand declare so the lead runs up to it. Blackwood (4NT) counts aces before committing to slam. Each trades a little natural bidding for a question that comes up often and changes the contract."),
      s("cost", "Conventions have a price", "Every convention costs memory, partnership discipline and disclosure to the opponents (they are entitled to know your agreements). A convention only earns its place if the question it asks arises frequently and the answer changes your bid. A forgotten or half-remembered convention is worse than none, because partner will take your call at its natural face value. Sound partnerships start with a handful of well-drilled agreements, not a long list."),
      s("families", "Families of system", "Whole systems, not just single calls, come in families. Most players use a NATURAL system: suit bids mean roughly what they say, built around either five-card majors (Standard American / SAYC and 2-over-1, with a 15–17 notrump — common in North America) or four-card majors (Acol, often with a weak 12–14 notrump — common in Britain and the Commonwealth). A smaller group play a STRONG-CLUB system such as Precision, where a 1♣ opening is artificial and shows a strong hand while every other opening is tightly limited, which lets partner judge the auction sooner. None of these is 'right' — each trades some accuracy in one area for simplicity or pre-emption in another. What matters is that both partners have agreed the same system before the first board. BridgeGuru's pilot teaches a plain natural five-card-major system so there is a common baseline; an instructor can layer their own conventions on top of it."),
    ],
    quiz: [
      { question: "Why does a partnership agree to play 2♣ over 1NT as Stayman rather than natural?", options: ["\"Do you have a four-card major?\" comes up often and can change the contract", "A convention always scores better", "The rules require Stayman over 1NT"], correctIndex: 0, explanation: "A 4-4 major fit opposite 1NT is common and often makes 4♥/4♠ better than 3NT — a frequent, contract-changing question." },
      { question: "What is the main cost of adding a convention?", options: ["It slows the auction down", "Memory, partnership discipline, and disclosure to the opponents", "You can no longer play in that suit at all"], correctIndex: 1, explanation: "Both partners must remember it and it must be disclosed. An unremembered convention is worse than none." },
      { question: "A convention is best described as…", options: ["a stronger way of bidding naturally", "a bid that shows extra points", "an agreed artificial meaning for a call, trading a rarely-needed natural meaning for a useful question"], correctIndex: 2, explanation: "It's an agreement to use a call artificially where the natural meaning is seldom missed." },
      { question: "Your partner has clearly forgotten a convention and bids it. How will you read the call if you also don't apply the convention?", options: ["As the convention anyway", "Naturally — at its face value — which is why forgotten conventions are dangerous", "As a pass"], correctIndex: 1, explanation: "Without the agreement in force you take the call naturally, and the partnership is now on different pages." },
      { question: "In a Precision (strong-club) system, what does a 1♣ opening show?", options: ["a strong hand — it is artificial, not a natural club suit", "at least five clubs, like a natural system", "exactly a balanced 12–14 points"], correctIndex: 0, explanation: "Strong-club systems use 1♣ as an artificial strong bid; the other openings are then tightly limited." },
      { question: "Two good players sit down together for the first time. What must they settle before the first board?", options: ["who is the stronger player", "which bidding system and conventions they are both playing", "nothing — good players adapt call by call"], correctIndex: 1, explanation: "A system only works if both partners have agreed the same one in advance; the specific family matters less than the agreement." },
    ],
  },

  "partnership-fit": {
    snippets: [
      s("eight-card-fit", "Eight is a fit", "When your side holds eight or more cards in a suit, that suit is a \"fit\" and is usually the right trump suit. With eight trumps you control the suit — the defenders have at most five and cannot easily draw yours or over-ruff — and the short trump hand can make extra tricks by ruffing. Most constructive auctions are a search for an eight-card major fit first, then notrump, then a minor fit."),
      s("support-first", "Support tends to beat a new suit", "When partner opens a major and you hold four-card support with a normal responding hand, raising is usually better than introducing your own suit. It tells partner immediately that the fit exists and roughly how strong you are, so the partnership can judge the level. Bidding your own suit when you already have a fit for partner's just delays the message and can lose the auction."),
      s("raise-strength", "Say how good the raise is", "A raise carries a strength as well as a fit. A simple raise (1♥–2♥) shows about 6–9 support points and no more; an invitational raise (1♥–3♥ or a system gadget) shows about 10–12; a raise straight to game shows either the values for game or a weak hand with lots of trumps bidding to obstruct. Getting the strength of your raise right is how the partnership stops in the making part-score or reaches the making game."),
    ],
    quiz: [
      { question: "How many combined cards make a trump fit?", options: ["Six", "Seven", "Eight"], correctIndex: 2, explanation: "Eight or more. With eight trumps you control the suit and the short hand can ruff for extra tricks." },
      { question: "Partner opens 1♠. You hold four spades and about 8 points with a side four-card diamond suit. Best call?", options: ["1NT", "2♦", "2♠"], correctIndex: 2, explanation: "You have a fit and a minimum responding hand — raise to 2♠ and show it now." },
      { question: "1♥ – 2♥ shows roughly…", options: ["6–9 support points, a simple raise", "the values for game", "a strong balanced hand"], correctIndex: 0, explanation: "A single raise is a limit bid: about 6–9 and no more, so partner knows how high to go." },
      { question: "Why prefer raising partner's major to bidding your own new suit when you have a fit?", options: ["A new suit is illegal here", "It tells partner about the fit and your strength at once, so the level can be judged", "New suits can never be trumps"], correctIndex: 1, explanation: "Support first: the fit + strength message lets the partnership place the contract right away." },
    ],
  },

  "competitive-auctions": {
    snippets: [
      s("overcall", "The overcall", "When an opponent opens, you can still enter the auction. An overcall names your own long, strong suit and needs less than an opening hand — a good five-card-or-longer suit is the main requirement. It competes for the contract, takes bidding space from the opponents, and (not least) tells your partner what to lead. The stronger the suit, the safer the overcall, because the danger is being doubled and going for a big penalty."),
      s("takeout-double", "The takeout double", "A double of a low natural bid is usually not for penalty — it is \"takeout\", asking partner to bid. It shows opening values, shortness in the opponent's suit, and support for the other three suits. Partner is expected to name their best of those suits, even with a weak hand. Contrast the two shapes: an overcall has one long suit of its own; a takeout double has support for everything except the enemy suit."),
      s("keep-competing", "Why compete at all", "Letting the opponents play at a comfortable low level unchallenged hands them the part-score for free. Competing pushes them a level higher, where they may go down, or lets your side win the part-score, or points partner to a good lead and a possible sacrifice. It has a cost — you can get doubled — so competitive bidding is a judgement of vulnerability, suit quality and how much the deal is worth."),
    ],
    quiz: [
      { question: "Your right-hand opponent opens 1♥ and you double for takeout. Partner is weak with four spades. Partner should…", options: ["bid spades", "pass — the double is for penalty", "bid 1NT"], correctIndex: 0, explanation: "A takeout double asks partner to name a suit. With four spades, partner bids spades even when weak." },
      { question: "The main requirement for a one-level overcall is…", options: ["opening-hand strength", "a good five-card-or-longer suit", "shortness in the opener's suit"], correctIndex: 1, explanation: "An overcall is about the suit — a good long suit — and needs less than an opening hand." },
      { question: "A takeout double shows…", options: ["a long strong suit of your own", "a wish to defend and collect a penalty", "opening values, shortness in their suit, and support for the other suits"], correctIndex: 2, explanation: "That's the takeout shape: short in their suit, ready for any of the others, asking partner to choose." },
      { question: "One reason to compete rather than pass is…", options: ["it is required after an opponent opens", "it can push the opponents too high, win your side the part-score, or guide partner's lead", "doubles are impossible if you pass"], correctIndex: 1, explanation: "Competing contests the part-score and directs the defence — at the risk of being doubled, which is a judgement call." },
    ],
  },

  "count-winners-losers": {
    snippets: [
      s("stop-and-count", "Count before you play", "The first move as declarer is not to play a card — it is to count. In notrump, count your sure winners: cards that will take a trick right now, no work needed. Compare that with the number you need. In a suit contract, count your losers: tricks the defenders can take, usually the missing top cards in each suit. The count converts a vague hand into a specific problem you can solve."),
      s("notrump-example", "A notrump example", "In 3NT you count: ♠A K = 2, ♥A = 1, ♦A K Q x x = 3 top plus two long-card tricks once the suit is set up, ♣A = 1. That is eight cashing tricks and a ninth waiting in the diamond length. Now the plan writes itself: knock out nothing, just play diamonds until the suit is established, being careful not to block it. You are no longer guessing — you have a target and a source for the extra trick."),
      s("suit-example", "A suit-contract example", "In 4♠ you count losers: perhaps one spade (a missing king), one heart (a missing ace), two diamonds (missing A and K). That is four losers and you can afford three. The plan is to get rid of one — ruff a diamond in dummy, or discard a diamond on a long side suit, or take a finesse. Counting first tells you exactly how many losers you must dispose of and stops you drawing trumps prematurely and losing your ruff."),
    ],
    quiz: [
      { question: "You reach 4♥ with a solid trump suit. Your first action at trick one should be to…", options: ["count your losers and look for ways to avoid enough of them", "draw trumps immediately", "cash your side aces"], correctIndex: 0, explanation: "In a suit contract, count losers first — then decide how to ruff, discard or finesse them away." },
      { question: "In 3NT you count seven immediate winners. Your plan must…", options: ["cash the seven quickly and hope", "develop two more tricks before the defenders take five", "concede two tricks straight away"], correctIndex: 1, explanation: "You need nine; the plan develops two more while you still control the other suits." },
      { question: "In notrump you count ______; in a suit contract you count ______.", options: ["losers; winners", "winners; winners", "winners; losers"], correctIndex: 2, explanation: "Notrump: count sure winners against the target. Suit contract: count losers against what you can afford." },
      { question: "Counting four losers in 4♠ when you can afford three tells you…", options: ["the contract cannot be made", "you must dispose of exactly one loser — by ruff, discard or finesse", "to give up and concede"], correctIndex: 1, explanation: "The count defines the task: find one trick, e.g. a dummy ruff or a discard on a long suit." },
    ],
  },

  "declarer-plan": {
    snippets: [
      s("before-trick-one", "Make the plan before you call for dummy's card", "When dummy goes down, pause. Count winners (notrump) or losers (suit). Identify which suits can be developed for extra tricks — long suits to establish, honour positions to finesse. Spot the dangers — a defensive suit that could run, a bad trump break. Check your entries: can you reach the hand that holds the winners when you need to? Only then play to trick one."),
      s("develop", "Where do the extra tricks come from", "Extra tricks come from a small number of standard sources: length (playing a long suit until the defenders' cards are gone and the rest are winners), strength (driving out a high card so your next one is good), position (leading toward an honour so it scores when the missing honour is favourably placed — a finesse), and trumps (ruffing losers in the short trump hand). Naming the source before you start keeps you from drifting."),
      s("timing-and-danger", "Timing and the danger hand", "Often the make depends on the order of play and on which defender you let in. If a heart switch from West would sink you but East cannot attack hearts, arrange to lose any necessary trick to East — the \"safe\" hand — not West. And take your developing action before you cash winners you might need as entries. A good plan sequences the whole hand, not just the next trick."),
    ],
    quiz: [
      { question: "What should declarer do before playing to trick one?", options: ["cash every ace", "count winners or losers and form a plan", "draw all the trumps"], correctIndex: 1, explanation: "Plan first: count, find the extra-trick source, check entries and dangers, then play." },
      { question: "Which is NOT a standard source of extra tricks?", options: ["establishing a long suit", "a finesse", "playing the highest card at every opportunity"], correctIndex: 2, explanation: "Length, strength, position (finesse) and ruffing are the sources. Grabbing every high card early is how contracts get botched." },
      { question: "A heart switch from West beats you, but East can't lead hearts effectively. You should arrange to lose a needed trick to…", options: ["West, the danger hand", "East, the safe hand", "either — it makes no difference"], correctIndex: 1, explanation: "Lose to the hand that cannot hurt you. East is safe; West is the danger hand." },
      { question: "Why check entries during the plan?", options: ["to count the opponents' points", "so you can reach the hand holding your winners at the moment you need to", "entries only matter in defence"], correctIndex: 1, explanation: "A technically sound suit is useless if you can't get to the winners you have set up." },
    ],
  },

  "finesse": {
    snippets: [
      s("what-it-is", "What a finesse is", "A finesse is a way to score a trick with a card that is not the highest outstanding, by taking advantage of where a missing honour sits. With A-Q opposite small cards, you lead low toward the A-Q and, if the player before the queen follows low, you play the queen. It wins whenever that player holds the king — about half the time — instead of never."),
      s("lead-toward", "Lead toward the card you hope to score", "The mechanics matter: you lead from the hand opposite your tenace (the A-Q, or K-J, etc.), so the defender who might hold the missing honour has to play before you decide. If you instead lead the queen from the A-Q hand, a defender with the king simply covers and your finesse is dead. \"Lead toward\" the honour, low card first."),
      s("which-way", "Working out which way to finesse", "The finesse works only against a specific defender — the one who plays before your tenace. Use the auction and the early play to place the missing honour: an opponent who opened the bidding rates to hold it; an opponent who has already shown up with values is a better bet than their silent partner. When you have a two-way guess for a queen with equal length, other clues (a preempt, a count of another suit) break the tie."),
    ],
    quiz: [
      { question: "Dummy has ♠A Q 4; your hand has ♠7 3 2. You lead the ♠2 and next hand follows with the ♠5. From dummy you play…", options: ["the ♠A", "the ♠Q", "the ♠4"], correctIndex: 1, explanation: "Play the queen — the finesse. It wins whenever the player before dummy holds the king. Rising with the ace throws the extra trick away." },
      { question: "With A-Q opposite small cards, the right technique is to…", options: ["cash the ace, then lead the queen", "lead a low card from the small holding toward the A-Q", "lead the queen from the A-Q hand"], correctIndex: 1, explanation: "Lead toward the tenace so the danger defender must commit first. Leading the queen lets a defender with the king cover." },
      { question: "A finesse against the king in a suit succeeds roughly…", options: ["always", "about half the time — when the key defender holds the king", "only against a defender who bid"], correctIndex: 1, explanation: "It works when the missing honour sits with the defender who plays before your tenace — about 50% with no other information." },
      { question: "An opponent opened the bidding. When you have a choice, you should tend to finesse…", options: ["through the opener — placing the missing honour with them", "through the silent defender", "it makes no difference"], correctIndex: 0, explanation: "The player with the announced values is the favourite to hold a missing honour; finesse them for it." },
    ],
  },

  "defence-signals": {
    snippets: [
      s("defence-is-teamwork", "Defence is two hands working together", "Declarer sees 26 cards and controls them all. Each defender sees only 13 plus dummy, and the two defenders may not talk. So good defence depends on the small legal messages you can send with the cards you choose to play — signals — and on watching for the ones partner sends you. A defender who plays purely for their own hand is defending with half a partnership."),
      s("attitude", "The first signal: attitude", "When partner leads a suit and you cannot beat what is on the table, the card you play is a signal about that suit. In the common method, a deliberately high spot card means \"I like this suit — keep leading it\"; a low one means \"I have nothing useful here — look elsewhere\". So on partner's ♠A, holding ♠9 4, play the ♠9 to encourage; holding ♠5 3 2, play the ♠2 to discourage."),
      s("count-and-preference", "Count and suit-preference come next", "Beyond attitude, two more messages exist. Count: playing high-then-low shows an even number of cards in the suit, low-then-high an odd number — it tells partner when a suit is about to run out or run for you. Suit-preference: when neither attitude nor count is the point, the size of a card can point partner to which other suit to switch to (a high card for the higher-ranking suit, a low card for the lower). Which signal applies is a partnership agreement; start with attitude and add the others deliberately."),
    ],
    quiz: [
      { question: "Partner leads the ♥A. You hold ♥9 4 and want partner to continue hearts. You play…", options: ["the ♥4", "the ♥9", "it doesn't matter"], correctIndex: 1, explanation: "A high spot card encourages — \"keep leading hearts\"." },
      { question: "An attitude signal tells partner…", options: ["the exact contract", "whether you want them to continue the suit they led", "that they may stop following suit"], correctIndex: 1, explanation: "Attitude = like it / don't like it about the led suit. High encourages, low discourages (standard method)." },
      { question: "Playing high-then-low in a suit shows…", options: ["an even number of cards (count signal)", "a strong holding", "a request to switch suits"], correctIndex: 0, explanation: "That's a count signal: high–low = even, low–high = odd." },
      { question: "Why do signals matter so much on defence?", options: ["they are worth bonus points", "the two defenders can't talk and each sees only half the picture", "declarer must obey them"], correctIndex: 1, explanation: "Signals are the only way two hidden defending hands can pool information." },
    ],
  },

  "entries-timing": {
    snippets: [
      s("what-an-entry-is", "An entry is a way into a hand", "An entry is a card that lets you win a trick in a particular hand, so you can then lead from that hand. Setting up a long suit in dummy is pointless if you cannot get to dummy to cash it. Entries are a resource: they are limited, they get used up, and a plan that ignores them fails even when every suit \"works\"."),
      s("count-and-preserve", "Count them, then protect them", "During the plan, label every certain entry to each hand. Then sequence the play so you do not spend an entry before you need it. The classic error is cashing a side-suit ace early when that ace was the only later route to the winners you are about to establish — the suit comes good and you cannot reach it. Duck, or win in the other hand, to keep the entry alive."),
      s("timing", "Timing: do the work while you still control the hand", "Timing is the order of operations. Develop your extra tricks — knock out a stopper, establish a suit — before you cash winners, and before the defenders can establish enough of their own. In notrump especially, whoever sets up their long suit first, with entries intact, usually wins the race. Drawing trumps, cashing winners and taking finesses all have a right moment; the plan decides it in advance."),
    ],
    quiz: [
      { question: "Why preserve an entry?", options: ["to be able to reach the hand that holds your established winners", "to change the contract", "to avoid following suit"], correctIndex: 0, explanation: "An entry is your route back to the winners you set up; spend it too early and they're stranded." },
      { question: "Dummy has ♦A K Q 5 4 and no other entry; your hand has ♦7 3. To use the long diamonds you should…", options: ["cash ♦A K and hope the suit is 3-3", "duck the first round, keeping ♦A K as the entry and the length", "cash all your other winners first"], correctIndex: 1, explanation: "Duck once so the suit sets up while dummy's A K still provide the way back in." },
      { question: "In notrump, the race is usually won by…", options: ["whoever cashes aces fastest", "whoever draws trumps", "whoever establishes their long suit first with entries intact"], correctIndex: 2, explanation: "Length wins notrump; the side that sets up and can reach its long suit first takes control." },
      { question: "\"Timing\" in declarer play means…", options: ["playing quickly", "the order of operations — developing tricks before cashing winners and before the defence sets up theirs", "the length of the session"], correctIndex: 1, explanation: "Timing is sequencing: do the establishing work first, while you still control the hand." },
    ],
  },

  "trumps": {
    snippets: [
      s("the-power", "The one power of a trump", "In a suit contract the named suit is trump for all 13 tricks. Its power is total: a trump played by someone void in the led suit beats every card of that suit, however high — a lowly ♠2 used to ruff defeats the ♥A K Q sitting in the led suit. The rest of the time, when trumps are not led and nobody ruffs, cards rank normally within each suit."),
      s("ruffing", "Ruffing: making small trumps into tricks", "Ruffing means playing a trump because you have run out of the suit that was led. Two everyday uses: you ruff to stop the opponents cashing winners in a suit you are now void in, and you ruff away your own losers — a losing card in a side suit disappears if you can trump it in the other hand. Declarers often plan around how many ruffs they can take before drawing trumps."),
      s("the-fit", "Why a fit is worth so much", "Count the trumps: 13 exist. If your side holds eight, the opponents hold five, and you can usually pull those out — 'drawing trumps' — in two or three rounds, then run your winners safely. Hold only seven and the opponents' six trumps can wreck the hand, ruffing your winners and scoring separately. Eight is the usual minimum a partnership looks for before choosing a suit as trump; nine or more is a big asset and often means bidding higher."),
    ],
    quiz: [
      { question: "Spades are trump. Hearts are led; the fourth player is void in hearts and plays ♠3. The first three played ♥A, ♥K, ♥Q. Who wins?", options: ["the ♥A", "the ♥Q, as the last heart played", "the ♠3"], correctIndex: 2, explanation: "A trump played by a void player beats any card of the led suit — the ♠3 wins over the ♥A K Q." },
      { question: "What is 'ruffing'?", options: ["playing a trump because you are void in the suit led", "leading a trump on purpose", "winning the last trick"], correctIndex: 0, explanation: "Ruffing is playing a trump when you cannot follow the suit that was led." },
      { question: "You and partner hold eight spades between you. How many do the opponents hold?", options: ["four", "five", "six"], correctIndex: 1, explanation: "13 − 8 = 5 trumps sit with the defenders." },
      { question: "Why does a hand with a short side suit gain value when you have a trump fit?", options: ["short suits score bonus points", "short suits are always safe", "with spare trumps you can ruff losers in that suit"], correctIndex: 2, explanation: "A card you would otherwise lose can be trumped away when you have trumps to spare." },
      { question: "In a no-trump contract, where do extra tricks usually come from?", options: ["ruffing with low cards", "high cards and long suits, since nothing beats the suit led", "doubling the opponents"], correctIndex: 1, explanation: "No-trump has no ruffing; length and honours are the only trick sources." },
    ],
  },

  "dummy-and-play": {
    snippets: [
      s("first-trick", "The first trick, step by step", "1) The auction ends with three passes. 2) The defender on declarer's left leads a card face-up. 3) Declarer's partner spreads their hand face-up as the dummy, suits separated. 4) Declarer plays a card from dummy, then the second defender plays, then declarer plays from hand. That is trick one, and whoever won it leads to trick two."),
      s("one-brain", "One person, twenty-six cards", "Declarer sees their own 13 and all of dummy's 13 and directs both. That is a real advantage over the defenders, who each see only their own 13 plus dummy. It is also why declarer play is a planning skill: before touching dummy, a good declarer works out how the 26 cards will combine to make the tricks the contract needs."),
      s("dummy-silent", "Dummy is a spectator", "Once the hand is on the table the dummy player folds their arms: no suggesting a card, no warning about a revoke, no questions. They may speak only to try to prevent an irregularity by declarer, nothing more. For a learner practising as declarer this is freeing — there is no partner to consult, so the plan has to be yours."),
    ],
    quiz: [
      { question: "Who chooses which card is played from dummy?", options: ["the dummy player", "declarer", "whichever defender is next"], correctIndex: 1, explanation: "Declarer plays every card from dummy as well as from their own hand." },
      { question: "In what order does the first trick go?", options: ["opening leader, then dummy, then the other defender, then declarer", "dummy, then declarer, then both defenders", "all four players at once"], correctIndex: 0, explanation: "The lead comes first, then play proceeds clockwise: dummy, second defender, declarer." },
      { question: "What can the dummy player do during the play?", options: ["advise declarer quietly", "play their own hand as normal", "nothing — they take no part"], correctIndex: 2, explanation: "Dummy is out of the play once the hand is spread." },
      { question: "How many hands can declarer see?", options: ["just their own", "their own and dummy — 26 cards", "all four hands"], correctIndex: 1, explanation: "Declarer sees 26; each defender sees 13 plus dummy." },
      { question: "Who leads to trick two?", options: ["declarer, always", "the player who won trick one", "the opening leader again"], correctIndex: 1, explanation: "The winner of each trick leads to the next, whichever seat that is." },
    ],
  },

  "hand-strength": {
    snippets: [
      s("the-count", "The 4-3-2-1 count", "Every ace is 4 points, every king 3, every queen 2, every jack 1. Tens and below count nothing here. The pack holds 40 points, so an average hand is 10. After a few sessions you will add your count almost without thinking — it is the first thing to do with a new hand."),
      s("thresholds", "What the numbers mean", "About 12–13 points and you have enough to open and start describing your hand. About 6 and you have enough to answer if partner opens; below that you usually pass, which tells partner you are broke. For contracts: roughly 25 combined points across the partnership is the usual line for a game, and about 33 for a small slam. These are guidelines the whole bridge world shares, which is what makes them useful."),
      s("beyond-points", "Where points mislead", "A flat 4-3-3-3 shape with no long suit plays a trick worse than the count suggests — downgrade it. A six-card suit, or a known nine-card fit with partner, plays better — upgrade it. Queens and jacks stuck in your short suits are often wasted, while the same honours in your long suit pull their weight. Points get the conversation started; shape and fit finish it."),
    ],
    quiz: [
      { question: "Add the high-card points: ♠A K Q ♥4 3 2 ♦J 10 9 ♣8 7 6 5.", options: ["eight", "ten", "thirteen"], correctIndex: 1, explanation: "9 in spades plus the ♦J = 10." },
      { question: "You pick up 5 high-card points and it is your turn to open. The normal action is…", options: ["pass — you are below opening strength", "open your longest suit", "open 1NT"], correctIndex: 0, explanation: "About 12–13 is the opening line; 5 is a clear pass." },
      { question: "Roughly how many combined points does a partnership look for before bidding a game?", options: ["about 20", "about 25", "about 33"], correctIndex: 1, explanation: "≈25 for game, ≈33 for a small slam." },
      { question: "Which hand is worth more than its point count suggests?", options: ["a flat 4-3-3-3 twelve-count", "a twelve-count with three queens and a jack in the short suits", "a twelve-count with a six-card spade suit"], correctIndex: 2, explanation: "Length is playing strength the raw count doesn't capture." },
      { question: "How many high-card points are in the whole pack?", options: ["37", "40", "52"], correctIndex: 1, explanation: "4 × (4 + 3 + 2 + 1) = 40." },
    ],
  },

  "bidding-as-language": {
    snippets: [
      s("messages", "Every call says something", "A one-level opening says roughly 'opening strength, and this is my longest suit.' A raise of partner's suit says 'we have a fit, and here is about how much I have.' A new suit says 'I have length here too, and I want to keep describing.' No-trump bids say 'balanced, about this many points.' Partner decodes each call and updates their picture of your 13 cards."),
      s("two-questions", "Strain and level", "The whole auction answers two questions. Strain: do we have an eight-card fit to make trump, or is no-trump better? Level: do we have the values for a part-score, a game, or a slam? Once both are settled the auction is over, and good partnerships settle them in as few calls as possible so the opponents learn the least."),
      s("pass-is-a-call", "Pass is information", "Passing is not sitting out. When partner opens and you pass, you are saying 'fewer than about 6 points — expect nothing from me.' When a hand is passed out, all four players have said 'no contract I want to play.' Treat pass as a deliberate message, because partner does."),
    ],
    quiz: [
      { question: "Partner opens 1♠ and you hold 4 points and three spades. What does a pass tell partner?", options: ["that you want to defend", "that you have a very weak hand and no reason to bid", "that you have long spades"], correctIndex: 1, explanation: "A pass over partner's opening shows fewer than about 6 points." },
      { question: "What two things does an auction settle?", options: ["who deals next and the score", "vulnerability and seating", "the strain and the level of the contract"], correctIndex: 2, explanation: "Which denomination plays best, and how high to go." },
      { question: "You can make nine tricks in hearts but you bid 5♥ (eleven tricks). What is likely to happen?", options: ["you go down and lose points", "you score a bonus for bravery", "nothing — you only need to make more than half"], correctIndex: 0, explanation: "Bidding more than you can make concedes a penalty; the target is the highest makeable contract." },
      { question: "Why do strong partnerships keep the auction short and cheap?", options: ["to save time", "so the defenders learn as little as possible about the hands", "because long auctions are against the rules"], correctIndex: 1, explanation: "The opponents hear every call; needless bidding helps them defend." },
      { question: "A raise from 1♥ to 2♥ mainly tells partner:", options: ["you have more hearts than they do", "you have a heart fit and roughly this much strength", "you want them to pass"], correctIndex: 1, explanation: "A simple raise shows support for the suit and limited values." },
    ],
  },

  "first-bids": {
    snippets: [
      s("opening", "When you open", "Add your points. About 12–13 and up, with no one having bid, you open. Prefer your longest suit; with two five-card suits, the higher-ranking; with a balanced hand (no singleton, at most one doubleton) in your notrump range, open 1NT and show strength and shape in one call. Below about 12, pass — you may still get to bid later."),
      s("answering", "When partner opens", "First: do I have about 6 points? If not, pass, and partner knows you are broke. If yes: do I have a fit — usually four cards — in partner's suit? If yes, raise, low with a minimum and higher with more. If no fit, name your own longest suit at the cheapest level. Each of these is a message that helps partner place the contract."),
      s("why-support-first", "Support before self", "New players love bidding their own suits. But a known eight-card fit is worth more than a marginally longer suit of your own, because a fit gives the partnership control and ruffing power. So with four of partner's suit and a hand worth a bid, raise first and mention your own suits later, if at all."),
    ],
    quiz: [
      { question: "It is your turn to open. You hold 9 points and a five-card club suit. What do you do?", options: ["pass — below opening strength", "open 1♣", "open 1NT"], correctIndex: 0, explanation: "About 12–13 is the opening line; 9 is a pass." },
      { question: "Partner opens 1♠. You hold 3 points. Your call?", options: ["bid 1NT to keep it alive", "pass", "bid a new suit"], correctIndex: 1, explanation: "Below about 6 points, pass — partner needs to know you have nothing." },
      { question: "Partner opens 1♦. You hold 10 points, two diamonds, and five hearts. Best call?", options: ["raise to 2♦", "pass", "bid 1♥"], correctIndex: 2, explanation: "No diamond fit; show your own five-card suit cheaply and keep describing." },
      { question: "Partner opens 1♥. You hold 7 points and four hearts. Best call?", options: ["bid a new suit", "raise to 2♥", "pass"], correctIndex: 1, explanation: "Fit plus answering values — raise partner's suit." },
      { question: "Why raise partner's suit rather than bid your own slightly longer suit?", options: ["raising is always higher-scoring", "a known eight-card fit gives control and ruffing power that extra length alone doesn't", "the rules require you to support partner"], correctIndex: 1, explanation: "Finding and backing a fit is usually the priority once you have one." },
    ],
  },

  "full-deal-walkthrough": {
    snippets: [
      s("phases", "The eight phases", "Deal, sort-and-evaluate, auction, roles assigned, opening lead, dummy down, play of 13 tricks, score. Every deal has exactly these, in this order. When something feels confusing at the table it usually helps to ask which phase you are in and what that phase is for."),
      s("auction-to-play", "The auction feeds the play", "Nothing learned in the auction is wasted. As a defender you know declarer's rough strength and shape from the bidding, which guides your opening lead and your later discards. As declarer you know what the defenders did and did not bid. Strong players replay the auction in their heads before the first card."),
      s("made-or-set", "How a deal ends", "Count the declaring side's tricks. Equal to the contract: made — score it. More: made with overtricks, a little extra. Fewer: the contract is defeated ('set'), and the defenders score instead — more if it was doubled or the declarers were vulnerable. Then the cards are gathered and the next hand is dealt: fresh deal, fresh auction, fresh score."),
    ],
    quiz: [
      { question: "Put these in order: opening lead, auction, dummy down, deal.", options: ["deal, auction, opening lead, dummy down", "auction, deal, dummy down, opening lead", "deal, opening lead, auction, dummy down"], correctIndex: 0, explanation: "Deal the cards, bid the auction, the defender leads, then dummy comes down." },
      { question: "Who makes the opening lead?", options: ["declarer", "the defender to declarer's left", "the dummy player"], correctIndex: 1, explanation: "The player on lead is always to declarer's left, and leads before dummy appears." },
      { question: "3NT is the contract and declarer wins eight tricks. Result?", options: ["made with an overtrick", "made exactly", "defeated by one"], correctIndex: 2, explanation: "3NT needs nine; eight is one short, so the contract is defeated." },
      { question: "Why should a defender remember the auction during the play?", options: ["it is required by the rules", "it reveals declarer's likely strength and shape, guiding the defence", "it decides who leads to trick two"], correctIndex: 1, explanation: "The bidding is the defenders' main evidence about the hidden hands." },
      { question: "After a deal is scored, what happens?", options: ["the same deal is replayed", "a new hand is dealt with a fresh auction", "the winners deal to themselves again"], correctIndex: 1, explanation: "Each deal is independent: new cards, new auction, new score." },
    ],
  },
};
