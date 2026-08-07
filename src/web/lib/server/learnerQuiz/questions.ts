import "server-only";

// The placement quiz's question bank + answer key. Deliberately kept
// server-only and never sent to the client whole — getQuizQuestions()
// strips `correctIndex` before the questions ever leave the server, or the
// answer key would just be sitting in the network tab. A flat multiple-
// choice quiz was the explicit scope decision here (not an interactive
// bid/play simulator, which would need a real deal engine — a materially
// bigger, separate project).

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
  correctIndex: number;
}

export const QUIZ_QUESTIONS: QuizQuestion[] = [
  {
    id: "players",
    question: "How many players take part in a standard game of contract bridge?",
    options: ["2", "3", "4", "6"],
    correctIndex: 2,
  },
  {
    id: "cards-dealt",
    question: "How many cards does each player receive at the start of a deal?",
    options: ["10", "12", "13", "15"],
    correctIndex: 2,
  },
  {
    id: "suit-ranking",
    question: "What is the ranking of suits during bidding, from lowest to highest?",
    options: [
      "Clubs, Diamonds, Hearts, Spades",
      "Spades, Hearts, Diamonds, Clubs",
      "Hearts, Spades, Clubs, Diamonds",
      "Diamonds, Clubs, Spades, Hearts",
    ],
    correctIndex: 0,
  },
  {
    id: "no-trump",
    question: "What does bidding \"No Trump\" (NT) mean?",
    options: [
      "No one is allowed to bid further",
      "No suit is trump — card rank alone decides who wins each trick",
      "The hand is thrown in and redealt",
      "Every suit is trump at once",
    ],
    correctIndex: 1,
  },
  {
    id: "tricks-needed",
    question: "How many tricks must declarer win to make a contract of \"3 Hearts\"?",
    options: ["3", "6", "9", "13"],
    correctIndex: 2,
  },
  {
    id: "grand-slam",
    question: "What is a \"Grand Slam\"?",
    options: [
      "Winning the first trick",
      "Bidding and making exactly game",
      "Winning all 13 tricks",
      "Losing every trick on purpose",
    ],
    correctIndex: 2,
  },
  {
    id: "opening-points",
    question: "In most common bidding systems, roughly how many high card points does a hand usually need to open the bidding?",
    options: ["4–6", "8–10", "12–13", "20+"],
    correctIndex: 2,
  },
  {
    id: "dummy",
    question: "What is \"dummy\" in bridge?",
    options: [
      "A discarded hand from a previous deal",
      "The declarer's partner, whose hand is laid face-up after the opening lead",
      "A spectator who isn't playing",
      "The first card led to a trick",
    ],
    correctIndex: 1,
  },
  {
    id: "opening-lead",
    question: "Who makes the opening lead against a contract?",
    options: ["Declarer", "Dummy", "The defender to declarer's left", "The defender to declarer's right"],
    correctIndex: 2,
  },
  {
    id: "game-score",
    question: "In standard scoring, roughly how many trick points are needed in one hand to score a \"game\"?",
    options: ["40", "70", "100", "200"],
    correctIndex: 2,
  },
  {
    id: "sacrifice",
    question: "What does a \"sacrifice\" bid mean?",
    options: [
      "Bidding your best possible contract",
      "Passing every round without bidding",
      "Deliberately bidding a contract you expect to fail, to stop the opponents scoring more by making their own",
      "Doubling every opposing bid",
    ],
    correctIndex: 2,
  },
  {
    id: "finesse",
    question: "What is a \"finesse\"?",
    options: [
      "Discarding your highest card",
      "An attempt to win a trick with a lower card by playing around a higher card held by an opponent",
      "A penalty for a revoke",
      "Bidding a suit you don't actually hold",
    ],
    correctIndex: 1,
  },
];
