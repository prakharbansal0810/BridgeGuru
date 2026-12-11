/**
 * How long a reserved-but-unpaid slot is held while the payer completes
 * Checkout (ADR-003).
 *
 * Lives here, in code both halves import, because it is stated to the user
 * in the booking UI *and* enforced by the server's expiry sweep. Two copies
 * of this number would eventually disagree, and the failure mode is telling
 * someone their seat is held for longer than it actually is.
 */
export const PAYMENT_HOLD_MINUTES = 15;

/**
 * Response shapes returned by the Express API (src/backend). Kept hand
 * -written and deliberately narrow (mirrors each route's actual JSON, not
 * the full Prisma model) rather than sharing Prisma-generated types across
 * the HTTP boundary — Stage B (see ADR-002) is where that boundary
 * disappears; until then this file is the single source of truth for what
 * the two apps agree the wire format is.
 */

import type { HostDraft, InstructorDraft } from "./drafts";

export type Role = "learner" | "instructor" | "host" | "seeker" | "admin";

// GET /auth/me returns toPublicUser's fields plus children/guardian (see
// identityService.getUserWithRoles) — every other endpoint that hands back
// a user (signup/login/verify-code) returns the bare toPublicUser shape
// without those two, so they're optional here rather than on a separate type.
/** Reply to "send me a code": where the sign-in or reset code actually went. */
export interface CodeDelivery {
  /** "email" or "phone" — the channel that worked. */
  channel: "email" | "phone";
  /** Mostly hidden address or number, e.g. "p•••@gmail.com" or "+91 •••••• 4866". */
  sentTo: string;
  /** True when the first choice failed and the other channel was used instead. */
  fellBack: boolean;
}

export interface PublicUser {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  username: string | null;
  dob: string | null;
  roles: Role[];
  createdAt: string;
  emailVerified: boolean;
  phoneVerified: boolean;
  // Null until the learner placement quiz is completed — see
  // lib/server/learnerQuiz/service.ts.
  learnerLevel: string | null;
  children?: { id: string; name: string; username: string | null }[];
  guardian?: { id: string; name: string } | null;
}

export interface QuizQuestion {
  id: string;
  question: string;
  options: string[];
}

export type BridgeSuit = "S" | "H" | "D" | "C";
export type BridgeSeat = "N" | "E" | "S" | "W";
export interface BridgeCard { suit: BridgeSuit; rank: number }
export interface PlacementState {
  status: "bidding_in_progress" | "deal_in_progress" | "completed";
  assessmentId: string;
  difficulty?: "foundation" | "developing" | "advanced";
  bidding?: { system: BiddingSystemSummary; current: number; total: number; item: BiddingPracticeItem };
  contract?: string;
  turn?: BridgeSeat;
  hands?: Partial<Record<BridgeSeat, BridgeCard[]>>;
  tricks?: { leader: BridgeSeat; cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
  currentTrick?: { seat: BridgeSeat; card: BridgeCard }[];
  legalCardKeys?: string[];
  decisionPointStatus?: "pending" | "correct" | "incorrect" | "not_reached" | null;
  declarerTricksWon?: number | null;
  resultLevel?: "improver" | "competitive" | null;
  recommendation?: { title: string; concepts: string[] } | null;
  dimensions?: {
    bidding: { preferred: number; acceptable: number; review: number; total: number; systemVersionId: string; interpretation: string };
    cardPlay: { declarerTricksWon: number; decisionPointStatus: string; indicativeLevel: string };
  } | null;
  biddingReview?: Array<{
    itemVersionId: string; explanationVersionId: string; title: string; prompt: string;
    selectedCall: AuctionCall; preferredCall: AuctionCall; result: "preferred" | "acceptable" | "review"; feedback: string;
  }> | null;
}

export interface TrickPlayAnalysis {
  trickNumber: number;
  seat: BridgeSeat;
  handRole: "dummy" | "declarer" | "defender";
  cardPlayed: BridgeCard;
  actualTricksRemaining: number;
  bestTricksRemaining: number;
  wasOptimal: boolean;
  tricksLost: number;
  betterCards: BridgeCard[];
  /** Grounded, rule-based "why this was wrong and what it cost" prose — present only when !wasOptimal. */
  commentary?: string;
  /** Mistake-theme slugs (0-2) — present only when !wasOptimal. */
  themes?: string[];
}
export interface DealAnalysis { plays: TrickPlayAnalysis[]; totalTricksLost: number }

// --- Improvement engine: the weakness profile aggregated across a learner's completed deals ---
export interface WeaknessTheme {
  slug: string;
  label: string;
  coaching: string;
  pillar: "declarer" | "defence";
  occurrences: number;
  tricksBled: number;
  dealsAffected: number;
  lastSeen: string;
  progress: {
    series: number[];
    firstSeen: string;
    direction: "improving" | "holding" | "slipping" | "too_new";
  };
}
export interface WeaknessDrill {
  theme: string;
  label: string;
  coaching: string;
  source: "placement" | "defence" | "practice";
  trickNumber: number;
  tricksLost: number;
  cardPlayed: string;
  betterCards: string;
  href: string;
  actionLabel: string;
}
export interface WeaknessProfile {
  generatedAt: string;
  cardPlay: {
    dealsAnalysed: number;
    dealsPending: number;
    bySource: { placement: number; defence: number; practice: number };
    totalMistakes: number;
    totalTricksBled: number;
    untaggedMistakes: number;
    themes: WeaknessTheme[];
  };
  drills: WeaknessDrill[];
  generatedDrill: {
    theme: string;
    label: string;
    skeletonVersionId: string;
    seed: number;
    title: string;
    learnerSeat: "N" | "E" | "S" | "W";
    contract: string;
    practising: string;
    difficulty: { score: number; band: string; factors: string[] };
    band: { min: number; max: number };
    parMargin: number;
    onTarget: boolean;
  } | null;
  trend: {
    recent: Array<{ tricksBled: number; mistakes: number; source: "placement" | "defence" | "practice" }>;
    direction: "improving" | "holding" | "slipping" | "not_enough_data";
  };
  bidding: {
    attempts: number;
    reviews: number;
    byConcept: Array<{ conceptVersionId: string; title: string; attempts: number; reviews: number }>;
  };
  focus: Array<{
    kind: "card_play_theme" | "bidding_concept";
    title: string;
    detail: string;
    href: string;
    conceptVersionId?: string;
  }>;
  coachDrills: Array<{ assignmentId: string; title: string; coachNote: string | null; status: string }>;
}

// --- Solo defence trainer: you sit West, a bot partners and declares ---
export interface SignalCheckpoint { prompt: string; options: string[]; correctIndex: number; explanation: string }
export interface DefenceDealSummary {
  versionId: string;
  rung: number;
  skill: string;
  theme: string;
  title: string;
  brief: string;
  auctionNote: string;
  parDefenderTricks: number;
  bothSides: boolean;
  attempted: boolean;
  bestDefenderTricks: number | null;
  reachedPar: boolean;
  resumeAttemptId: string | null;
}
/** One rung of the nine-rung defence ladder. */
export interface DefenceRungSummary {
  rung: number;
  skill: string;
  blurb: string;
  dealCount: number;
  attempted: number;
  atPar: number;
  mastered: boolean;
  comingSoon: boolean;
  versionIds: string[];
}
/** Declarer-side replay of a defended deal ("Both-Sides"). Stateless — the
 *  client re-posts the growing play log each turn. */
export interface BothSidesState {
  status: "in_progress" | "complete";
  dealVersionId: string;
  title: string;
  keyIdea: string;
  contract: string;
  parTricks: number;
  declarer: BridgeSeat;
  dummy: BridgeSeat;
  youPlay: BridgeSeat[];
  yourHand: BridgeCard[];
  dummyHand: BridgeCard[];
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  legalCardKeys: string[];
  turn: BridgeSeat | null;
  declarerWon: number;
  defenceWon: number;
  tricksPlayed: number;
  tricksMade: number | null;
  beatContract: boolean | null;
  playLog: Array<{ seat: BridgeSeat; card: BridgeCard }>;
}
export interface GeneratedDefenceDrillSummary {
  versionId: string;
  themeSlug: string;
  title: string;
  difficulty: { score: number; band: string; factors: string[] } | null;
  parDefenderTricks: number | null;
  status: string;
  bestDefenderTricks: number | null;
  reachedPar: boolean;
  resumeAttemptId: string | null;
  lastAttemptId: string;
}
export interface DefenceRunState {
  attemptId: string;
  dealVersionId: string;
  generated?: boolean;
  theme: string;
  title: string;
  brief: string;
  keyIdea: string;
  auctionNote: string;
  status: "in_progress" | "complete";
  contract: string;
  turn: BridgeSeat | null;
  yourHand: BridgeCard[];
  /** False until West has made the opening lead — `dummy.cards` is empty while so. */
  dummyRevealed: boolean;
  dummy: { seat: BridgeSeat; cards: BridgeCard[] };
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  legalCardKeys: string[];
  partnerSignal: { card: BridgeCard; note: string; checkpoint: SignalCheckpoint | null } | null;
  cardsPlayed: number;
  // present only when status === "complete"
  postMortem?: TrickPlayAnalysis[];
  /** All four original 13-card hands — for the "walk through this deal" replay. */
  hands?: Record<BridgeSeat, BridgeCard[]>;
  yourTricksLost?: number;
  yourMistakes?: number;
  defenderTricks?: number;
  parDefenderTricks?: number;
  beatContract?: boolean;
  result?: "par" | "below_par";
}

/** Decision Lab "Rewind & Retry" branch state. Not persisted — the client
 *  accumulates `moves` and re-posts the growing list each turn. */
export interface RetryMove { hand: "declarer" | "dummy"; card: BridgeCard }
export interface PlacementRetryState {
  assessmentId: string;
  fromTrick: number;
  status: "retry_in_progress" | "retry_complete";
  turn: BridgeSeat;
  hands: Partial<Record<BridgeSeat, BridgeCard[]>>;
  remaining: { E: number; W: number };
  tricks: { leader: BridgeSeat; cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
  currentTrick: { seat: BridgeSeat; card: BridgeCard }[];
  legalCardKeys: string[];
  movesPlayed: number;
  branch?: { totalTricksLost: number; declarerTricksWon: number; plays: TrickPlayAnalysis[] };
  original?: { totalTricksLost: number; declarerTricksWon: number | null };
}

export interface PastAssessmentSummary {
  id: string;
  difficulty: string;
  resultLevel: string | null;
  declarerTricksWon: number | null;
  biddingPreferredCount: number | null;
  completedAt: string;
}

export type AnimationSceneType = "title"|"table"|"cards"|"auction"|"explain"|"prompt"|"deal";
export type DealStrain = "S"|"H"|"D"|"C"|"NT";
export interface DealPlayEntry { trick:number; seat:BridgeSeat; card:string }
export interface DealCheckpoint { afterTrick:number; question:string; answer:string }
export interface AnimationDeal {
  hands:Record<BridgeSeat,string[]>;
  level:number;
  strain:DealStrain;
  declarer:BridgeSeat;
  openingLeader:BridgeSeat;
  play:DealPlayEntry[];
  ddDeclarerTricks:number;
  checkpoints:DealCheckpoint[];
}
export interface BuildDealPlayResult { play:DealPlayEntry[]; ddDeclarerTricks:number; target:number; verdict:string; openingLeader:BridgeSeat }
export interface AnimationScene { id:string;type:AnimationSceneType;durationSeconds:number;heading:string;body:string;annotation:string;items:string[];focusSeat?:BridgeSeat;deal?:AnimationDeal }
export interface AnimationDocument { schemaVersion:1;conceptVersionId:string;title:string;teachingAngle:string;scenes:AnimationScene[] }
export interface AnimationDraft {
  id:string;conceptVersionId:string;title:string;teachingAngle:string;status:"draft"|"ready";createdAt:string;updatedAt:string;
  revision:{id:string;revisionNumber:number;document:AnimationDocument;note:string|null;createdAt:string};
}
export interface LessonAnimationAttachment { draftId:string;revisionId:string;revisionNumber:number;document:AnimationDocument }
export interface LessonSection { conceptVersionId:string; title:string; objective:string; explanation:string; activity:string; misconception:string; instructorNote:string; minutes:number;animation?:LessonAnimationAttachment }
export interface LessonPhase { kind:"warm_up"|"teach"|"demonstrate"|"checkpoint"|"assign"; title:string; minutes:number; detail:string }
export interface LessonDemonstration { dealVersionId:string; conceptVersionId:string; title:string; contractLabel:string; talkingPoints:string[] }
export interface LessonPracticeReference { dealVersionId:string;conceptVersionId:string;title:string;instruction:string;journeyVersionId?:string;biddingItemVersionId?:string }
export interface PracticeJourneySummary {versionId:string;title:string;objective:string;biddingItemVersionId:string;biddingConceptVersionId:string;dealVersionId:string;dealConceptVersionId:string;transitionInstruction:string}
export interface PracticeDealSummary { versionId:string;conceptVersionId:string;title:string;objective:string;contractLabel:string;defaultInstruction:string;journey?:PracticeJourneySummary }
export interface LessonDocument { title:string; learnerLevel:"beginner"|"improver"|"competitive"; objective:string; durationMinutes:number; agenda:LessonPhase[]; sections:LessonSection[]; demonstration?:LessonDemonstration; checkpoints:string[]; followUp:string[];practice?:LessonPracticeReference[] }
export interface LessonDraft { id:string; title:string; learnerLevel:string; objective:string; durationMinutes:number; status:"draft"|"edited"|"taught"|"rejected"; outcome:"used"|"lightly_adapted"|"substantially_rewritten"|"rejected"|null; createdAt:string; updatedAt:string; revision:{id:string;revisionNumber:number;document:LessonDocument;note:string|null;createdAt:string} }
export interface LearnerLessonDocument extends Omit<LessonDocument,"sections"> { sections:Array<Omit<LessonSection,"instructorNote">> }
export type InstructorPracticeReviewStatus="reviewed"|"follow_up";
export interface CardPlayPracticeSummary { id:string;conceptVersionId:string;dealVersionId:string;journeyVersionId:string|null;biddingItemVersionId:string|null;biddingStatus:"not_required"|"pending"|"completed";biddingResult:"preferred"|"acceptable"|"review"|null;title:string;instruction:string;status:"assigned"|"in_progress"|"completed";decisionPointStatus:string;declarerTricksWon:number|null;assignedAt:string;startedAt:string|null;completedAt:string|null;reviewStatus:InstructorPracticeReviewStatus|null;instructorFeedback:string|null;reviewedAt:string|null }
export interface LearnerLessonAssignment {
  id:string; occurrenceDate:string; slotIndex:number; status:"assigned"|"completed"; reflection:string|null;
  assignedAt:string; completedAt:string|null; instructorName:string;
  lesson:{draftId:string;revisionId:string;revisionNumber:number;document:LearnerLessonDocument};
  practiceAssignments:CardPlayPracticeSummary[];
}
export interface InstructorLessonAssignment {
  id:string;learnerName:string;bookingId:string;slotIndex:number;occurrenceDate:string;status:"assigned"|"completed";
  reflection:string|null;completedAt:string|null;lessonDraftId:string;lessonTitle:string;revisionNumber:number;practiceAssigned:number;practiceCompleted:number;practiceReviewed:number;
  practiceAssignments:Array<{id:string;title:string;dealVersionId:string;journeyVersionId:string|null;status:"assigned"|"in_progress"|"completed";decisionPointStatus:string;reviewStatus:InstructorPracticeReviewStatus|null}>;
}

export interface CardPlayPracticeState {
  assignmentId:string;status:"assigned"|"in_progress"|"completed";origin:string;selfDrillTheme:string|null;coachNote:string|null;title:string;instruction:string;conceptVersionId:string|null;dealVersionId:string;contract:string;
  perspective:"declarer"|"guided_defence";seatLabels:Record<BridgeSeat,string>;exposedDummy?:{seat:BridgeSeat;cards:BridgeCard[]};
  turn?:BridgeSeat|null;hands?:Partial<Record<BridgeSeat,BridgeCard[]>>;tricks?:Array<{leader:BridgeSeat;cards:Array<{seat:BridgeSeat;card:BridgeCard}>;winner?:BridgeSeat}>;currentTrick?:Array<{seat:BridgeSeat;card:BridgeCard}>;legalCardKeys?:string[];
  decisionPointStatus:string;declarerTricksWon?:number|null;outcomeFeedback:string|null;completedAt?:string|null;
  drillDecision?:null|{cardPlayed:string;betterCards:string;tricksLost:number;optimal:boolean};
  instructorReview:null|{status:InstructorPracticeReviewStatus;learnerFeedback:string;updatedAt:string};
  journey?:{stage:"bidding"|"card_play"|"complete";versionId:string;title:string;objective:string;transitionInstruction:string;system:BiddingSystemSummary;item:BiddingPracticeItem;evaluation:null|{attemptId:string;result:"preferred"|"acceptable"|"review";selectedCall:AuctionCall;preferredCall:AuctionCall;feedback:string;misconception:string;systemVersionId:string;selectedContractLabel:string;reviewedContractLabel:string;contractsMatch:boolean}};
}
export interface InstructorPracticeReviewDetail {
  learnerName:string;occurrenceDate:string;lessonTitle:string;lessonRevisionNumber:number;practice:CardPlayPracticeState;
  review:null|{id:string;status:InstructorPracticeReviewStatus;privateNote:string;learnerFeedback:string;createdAt:string;updatedAt:string};
}

export type ConceptLearningStatus = "not_started"|"learning"|"demonstrated"|"needs_review";
export interface LearnerConceptProgress {
  versionId:string;title:string;level:"beginner"|"improver"|"competitive";topics:string[];status:ConceptLearningStatus;reasons:string[];
  evidence:{foundationCompleted:boolean;assignedLessons:number;completedLessons:number;biddingAttempts:number;successfulBiddingDecisions:number;reviewBiddingDecisions:number;practiceAttempts:number;successfulPracticeDecisions:number;reviewPracticeDecisions:number;instructorReviewedPractice:number;instructorFollowUps:number;placementEvidence:"none"|"positive"|"review"};
}
export interface LearnerProgress {
  learner:{id:string;displayName:string;level:string|null;assessedAt:string|null};policyVersion:"learning-path-v1";
  nextAction:{kind:string;title:string;reason:string;href:string;conceptVersionId?:string};
  summary:{concepts:Record<ConceptLearningStatus,number>;foundationsCompleted:number;foundationsTotal:number;completedLessons:number;pendingLessons:number;completedPracticeDeals:number;pendingPracticeDeals:number;instructorReviewedPractice:number;instructorFollowUps:number;biddingAttempts:number;placementAttempts:number;attendedSessions:number;activeInstructorBookings:number};
  latestPlacement:null|{id:string;resultLevel:string|null;completedAt:string|null;bidding:null|{preferred?:number;acceptable?:number;review?:number;total?:number;interpretation?:string};cardPlay:null|{declarerTricksWon?:number;decisionPointStatus?:string;indicativeLevel?:string};declarerTricksWon:number|null};
  concepts:LearnerConceptProgress[];
}

// --- Content review: the launch sign-off checklist (admin) ---
export type ContentItemKind = "foundation" | "foundation_depth" | "mistake_theme" | "skeleton" | "defence_deal" | "bidding_item" | "principle";
export type ContentReviewStatus = "pending" | "reviewed" | "flagged";
export interface ContentReviewItem {
  kind: ContentItemKind;
  id: string;
  title: string;
  status: ContentReviewStatus;
  note: string | null;
  reviewerName: string | null;
  updatedAt: string | null;
}
export interface ContentReviewBoard {
  groups: Array<{ kind: ContentItemKind; label: string; launchCritical: boolean; reviewed: number; flagged: number; total: number; items: ContentReviewItem[] }>;
  summary: { reviewed: number; total: number; flagged: number; launchReady: boolean; launchCriticalRemaining: number };
}

// --- Skill rating: one honest number + transparent pillars ---
export type RatingPillarKey = "card_play" | "defence" | "counting" | "bidding";
export interface RatingPillar {
  key: RatingPillarKey;
  label: string;
  value: number;
  sampleSize: number;
  trend: "improving" | "holding" | "slipping" | "new";
  note: string;
}
export interface SkillRating {
  overall: number | null;
  band: string;
  pillars: RatingPillar[];
  basis: string;
}

// --- Deal of the day ---
export interface DailyPlayState {
  status: "in_progress" | "complete";
  contract: string;
  parTricks: number;
  yourHand: BridgeCard[];
  dummy: BridgeCard[];
  tricks: { leader: BridgeSeat; cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
  currentTrick: { seat: BridgeSeat; card: BridgeCard }[];
  legalCardKeys: string[];
  turn: BridgeSeat | null;
  nsWon: number;
  ewWon: number;
  tricksPlayed: number;
  tricksMade: number | null;
}
export interface DailyLanding {
  date: string;
  contract: string;
  streak: number;
  playersToday: number;
  attempt: DailyPlayState | null;
}
export interface DailyResult {
  date: string;
  contract: string;
  tricksMade: number;
  parTricks: number;
  target: number;
  outcome: string;
  beatPct: number | null;
  playersToday: number;
  streak: number;
  shareText: string;
}
export interface DailyDealAnalysis {
  contract: string;
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  hands: Record<BridgeSeat, BridgeCard[]>;
  analysis: DealAnalysis;
}
export interface GuestDailyState extends DailyPlayState {
  date: string;
  playLog: { seat: BridgeSeat; card: BridgeCard }[];
  guest: true;
  target: number;
  outcome: string | null;
  shareText: string | null;
}

// --- Analyse any hand: paste LIN / PBN / typed hands → vs-perfect breakdown ---
export interface AnalysedPlay {
  trickNumber: number;
  seat: BridgeSeat;
  handRole: "dummy" | "declarer" | "defender";
  cardPlayed: string;
  wasOptimal: boolean;
  tricksLost: number;
  betterCards: string;
  commentary: string | null;
  themes: Array<{ slug: string; label: string }>;
}
export interface HandAnalysis {
  source: "lin" | "pbn" | "fields";
  contract: string;
  declarer: BridgeSeat;
  hands: Record<BridgeSeat, BridgeCard[]>;
  parDeclarerTricks: number;
  parDefenderTricks: number;
  contractResult: string;
  graded: "declarer" | "defenders";
  playsAnalysed: number;
  totalTricksLost: number;
  plays: AnalysedPlay[];
  weaknessTags: Array<{ slug: string; label: string; tricksBled: number; count: number }>;
  note: string | null;
  /** Present only when a complete 13-trick play was pasted — drives the
   *  trick-by-trick replay stepper (same component as the placement Decision Lab). */
  replay?: {
    tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
    analysis: DealAnalysis;
  };
  /** Present with `replay` — the deal + full play order, so "Make a puzzle from
   *  this deal" can carve a one-decision puzzle out of it. Passed straight back
   *  to `createPuzzle`; the server re-validates. */
  puzzleSource?: {
    dealData: unknown;
    playLog: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  };
}

// --- "Students": a coach's roster (at-a-glance signals) + per-student weakness
//     profile + assign-a-drill. Was two screens (class dashboard + cockpit). ---
export interface CockpitStudent {
  learnerId: string;
  name: string;
  principlesStarted: number;
  principlesKnown: number;
  reviewsDue: number;
  rushBest: number;
  drillsSent: number;
  drillsCompleted: number;
  lastActive: string | null;
}
export interface CockpitRoster { totalPrinciples: number; students: CockpitStudent[] }
export interface CockpitLearnerDetail {
  learnerId: string;
  name: string;
  profile: WeaknessProfile;
  assignable: Array<{ slug: string; label: string; tricksBled: number; occurrences: number }>;
  sent: Array<{ assignmentId: string; theme: string | null; title: string; status: string; coachNote: string | null; assignedAt: string }>;
  assignedPuzzles: Array<{ slug: string; title: string; solved: boolean; assignedAt: string }>;
}

// --- Counting trainer: a 3-minute "count the hand" drill ---
export type CountingQuestionType = "suit_count" | "suit_unseen" | "trumps_out" | "tricks_won" | "total_tricks";
export interface CountingBoard {
  contract: string;
  trickNumber: number;
  yourHand: BridgeCard[];
  dummy: BridgeCard[];
  tricks: { leader: BridgeSeat; cards: { seat: BridgeSeat; card: BridgeCard }[]; winner?: BridgeSeat }[];
}
export type CountingMode = "review" | "memory";
export interface CountingSegmentStart {
  yourHand: BridgeCard[];
  dummy: BridgeCard[];
  remainingE: number;
  remainingW: number;
  nsWon: number;
  ewWon: number;
}
export interface CountingSessionState {
  id: string;
  status: "in_progress" | "complete";
  mode: CountingMode;
  score: number;
  total: number;
  answered: number;
  current: null | { index: number; type: CountingQuestionType; prompt: string; segmentFromTrickNo: number; board: CountingBoard; start: CountingSegmentStart | null };
  history: Array<{ index: number; type: CountingQuestionType; prompt: string; yourValue: number; correct: boolean; correctAnswer: number; explanation: string }>;
  byType: Array<{ type: CountingQuestionType; label: string; correct: number; asked: number }>;
}
export interface CountingLanding {
  streak: number;
  todayCount: number;
  bestScore: number | null;
  active: string | null;
  recent: Array<{ id: string; mode: CountingMode; score: number; total: number; completedAt: string }>;
}

type FoundationCard = { suit: "S" | "H" | "D" | "C"; rank: number };
export type FoundationInteraction =
  | { mode: "pick_card"; prompt: string; cards: FoundationCard[] }
  | { mode: "pick_seat"; prompt: string; you: "N" | "E" | "S" | "W"; options: readonly ("North" | "East" | "South" | "West")[] }
  | { mode: "pick_target"; prompt: string; label: string; targets: readonly number[] }
  | { mode: "play_card"; prompt: string; hand: FoundationCard[]; led?: FoundationCard; trump: "S" | "H" | "D" | "C" | null }
  | { mode: "trick_winner"; prompt: string; trick: { seat: "N" | "E" | "S" | "W"; card: FoundationCard }[]; trump: "S" | "H" | "D" | "C" | null };

export interface FoundationSnippet { id: string; heading: string; body: string }
export interface FoundationQuizQuestion { question: string; options: readonly string[] }
export interface FoundationConcept {
  id: string; versionId: string; title: string; level: "beginner" | "improver" | "competitive";
  topics: string[]; objective: string; explanation: string; example: string; misconception: string;
  durationMinutes: number; visual?: "partnership_table" | "suits";
  prerequisiteVersionIds: string[]; nextConceptVersionIds: string[];
  knowledgeCheck: { question: string; options: readonly string[] };
  interaction?: FoundationInteraction;
  snippets?: FoundationSnippet[];
  quiz?: FoundationQuizQuestion[];
  /** Basename of this concept's narrated video in /foundations (no extension).
   *  Absent for concepts with no video — the page then shows the written
   *  lesson expanded instead of collapsed. */
  video?: string;
}
export interface FoundationProgress { conceptVersionId: string; completedAt: string | null; updatedAt: string }
export interface FoundationsResponse {
  concepts: FoundationConcept[];
  progress: FoundationProgress[];
  access: { preview: boolean; previewCount: number; totalCount: number };
}
export interface FoundationAnswerResult { correct: boolean; legal: boolean; explanation: string; progress: FoundationProgress | null }
export interface FoundationQuizResult {
  result: {
    results: Array<{ correct: boolean; correctIndex: number; explanation: string }>;
    score: number; total: number; passMark: number; passed: boolean;
  };
  progress: FoundationProgress | null;
}
export interface InstructorConceptAnnotation {
  id: string; instructorId: string; conceptVersionId: string; note: string;
  overlays: Array<{ sceneId: string; type: "text" | "arrow" | "highlight" | "pause" | "prompt"; payload: Record<string, unknown> }>;
  createdAt: string; updatedAt: string;
}
export type BidStrain = BridgeSuit | "NT";
export type AuctionCall = {type:"pass"}|{type:"double"}|{type:"redouble"}|{type:"bid";level:1|2|3|4|5|6|7;strain:BidStrain};
export interface BiddingPracticeItem { id:string;versionId:string;conceptVersionId:string;title:string;level:"beginner"|"improver";tags:string[];learnerSeat:BridgeSeat;hand:Record<BridgeSuit,string>;auction:{dealer:BridgeSeat;vulnerability:"none"|"ns"|"ew"|"both";calls:Array<{seat:BridgeSeat;call:AuctionCall}>};prompt:string;legalCallKeys:string[] }
export interface BiddingAttemptSummary {id:string;itemVersionId:string;systemVersionId:string;context:"practice"|"placement"|"lesson";selectedCall:AuctionCall;result:"preferred"|"acceptable"|"review";createdAt:string}
export interface BiddingSystemSummary {id:string;versionId:string;name:string;summary:string;disclaimer:string}
export interface BiddingPracticeResponse {system:BiddingSystemSummary;items:BiddingPracticeItem[];attempts:BiddingAttemptSummary[]}
export interface BiddingEvaluation {attemptId:string;result:"preferred"|"acceptable"|"review";preferredCall:AuctionCall;feedback:string;misconception:string;systemVersionId:string;/** True when this was a repeat call on an already-graded item — feedback shown, not counted. */retry:boolean}

// --- "Bid it out" auction drills: the learner bids a whole auction, a bot takes the other three seats ---
export interface AuctionDrillSummary {versionId:string;conceptVersionId:string;title:string;objective:string;dealer:BridgeSeat;learnerSeat:BridgeSeat}
export interface AuctionDrillList {system:BiddingSystemSummary;drills:AuctionDrillSummary[]}
export interface AuctionDrillRunResult {
  drillVersionId:string;
  status:"complete"|"in_progress";
  dealer:BridgeSeat;
  learnerSeat:BridgeSeat;
  learnerHand:Record<BridgeSuit,string>;
  system:BiddingSystemSummary;
  auction:Array<{seat:BridgeSeat;call:string}>;
  turn:BridgeSeat|null;
  legalCallKeys:string[];
  callsPlayed:number;
  waitingForLearner:boolean;
  contract?:{level:number;strain:string;declarer:string}|null;
  contractLabel?:string;
  par?:{level:number;strain:BidStrain;declarer:BridgeSeat;label:string;reached:boolean;explanation:string};
  botCalls?:Array<{seat:string;call:string;rationale:string}>;
  learnerReview?:Array<{call:string;systemCall:string;result:"preferred"|"acceptable"|"review";note:string}>;
  hands?:Record<BridgeSeat,Record<BridgeSuit,string>>;
}

// The only time the PIN is ever available in the clear — only its argon2
// hash is persisted (see identityService.signupChild). Show it to the
// guardian once and don't try to fetch it again.
export interface ChildAccount {
  id: string;
  name: string;
  username: string;
  pin: string;
}

export interface Fee {
  id: string;
  regionCode: string;
  feeType: "provider" | "seeker";
  amount: number; // base display unit (e.g. 500 = ₹500), not paise/cents
}

export interface Region {
  code: string; // "IN", "SG", "GB", ...
  name: string;
  sym: string; // currency symbol for display, e.g. "₹"
  currency: string; // ISO 4217 — what money is actually charged in
  tz: number; // UTC offset in hours
  fees: Fee[];
  /**
   * Whether a payment in this region goes to a real gateway or the
   * simulated provider. Drives what the booking panel promises the user;
   * see ADR-003.
   */
  paymentsLive: boolean;
}

// Shapes below verified against live responses (curl against the real
// Docker backend), not just read off the service code — the two disagreed
// in a few places (e.g. Slot's hours are numbers, not "HH:MM" strings; rate
// shapes differ between instructors and hosts).

export interface Slot {
  day: string; // "Mon".."Sun"
  start: number; // hour, 0-23
  end: number;
  cap: number;
  enrolled: number;
  fmt?: "1to1" | "group"; // instructor slots only; hosts are always table play
}

/** Instructor rate: "one" = 1:1 rate, "grp" = group rate (0 if not offered), per region. */
export interface InstructorRate {
  region: string;
  one: number;
  grp: number;
}

/** Host rate: a single table-play fee per region. */
export interface HostRate {
  region: string;
  fee: number;
}

// row only exists once approved, so this is "applied"/"in_review" only
// transiently — see schema.prisma's VerificationStatus enum comment.
export type ProfileVerificationStatus = "applied" | "in_review" | "verified" | "rejected";
export type ApplicationStatus = "pending" | "approved" | "rejected";
/** What an applicant's own "where's my application" check returns — see marketplace/routes.ts's /me/status. */
export type ApplicantStatus = "none" | "pending" | "rejected" | "verified";

export interface PublicInstructor {
  userId: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  languages: string;
  credential: string;
  bio: string;
  levels: string[];
  modes: string[]; // "inperson" | "online"
  offlineLocations: string[];
  accomplishments: string[];
  alsoPartner: boolean;
  // True only when this person also has a live, verified HostProfile —
  // not just the self-reported alsoPartner flag above.
  alsoHost: boolean;
  taught: number;
  finished: number;
  playing: number;
  years: number;
  scheduleFrom: string;
  scheduleTo: string;
  holidays: unknown[];
  slots: Slot[];
  rates: InstructorRate[];
  verificationStatus: ProfileVerificationStatus;
}

export interface PublicHost {
  userId: string;
  name: string;
  city: string;
  country: string;
  timezone: string;
  credential: string;
  bio: string;
  standard: string;
  system: string;
  modes: string[];
  accomplishments: string[];
  scheduleFrom: string;
  scheduleTo: string;
  holidays: unknown[];
  slots: Slot[];
  rates: HostRate[];
  verificationStatus: ProfileVerificationStatus;
  // True only when this person also has a live, verified InstructorProfile.
  alsoInstructor: boolean;
}

export interface VerificationApplication {
  id: string;
  kind: "instructor" | "host";
  status: ApplicationStatus;
  applicantId: string;
  applicant?: { displayName: string; email: string | null; phone: string | null };
  draftData: Partial<InstructorDraft & HostDraft>;
  // Stored as its own column, not part of draftData — see
  // marketplace/routes.ts: `const { evidence, ...draft } = ...Schema.parse(...)`.
  evidence: string;
  createdAt: string;
}

/** GET /admin/users row — the admin "manage accounts" screen's data source. */
export interface AdminUser {
  id: string;
  displayName: string;
  email: string | null;
  phone: string | null;
  username: string | null;
  status: "active" | "suspended" | "deactivated";
  createdAt: string;
  roles: Role[];
  /** Whether any contact channel is verified — i.e. past the assertVerified gate. */
  verified: boolean;
  /** LLM content-polish access (ADR-020). `null` when the account isn't an approved instructor. */
  aiContentEnabled: boolean | null;
}

// POST /instructors/:id/bookings and POST /hosts/:id/bookings both return
// the raw Prisma row (createInstructorBooking/createHostBooking's `return
// booking` — no display-friendly shaping happens at creation time, only on
// the listing endpoints below). Field lists mirror the Booking/HostBooking
// Prisma models in schema.prisma.
export interface BookingRecord {
  id: string;
  learnerId: string;
  instructorId: string;
  slotIndices: number[];
  format: "1to1" | "group";
  perWeek: number;
  termMonths: number;
  totalSessions: number;
  paymentMethod: string;
  autoRenew: boolean;
  region: string;
  startDate: string;
  status: "active" | "cancelled" | "completed";
  createdAt: string;
}

export interface HostBookingRecord {
  id: string;
  seekerId: string;
  hostId: string;
  slotIndex: number;
  totalSessions: number;
  paymentMethod: string;
  region: string;
  startDate: string;
  status: "active" | "cancelled" | "completed";
  createdAt: string;
}

/** GET /seekers/me/bookings — display-shaped, unlike the raw creation response above. */
export interface SeekerHostBookingSummary {
  bookingId: string;
  hostId: string;
  hostName: string;
  day: string | null;
  start: number | null;
  end: number | null;
  totalSessions: number;
  startDate: string;
  region: string;
}

export type OccurrenceStatus = "completed" | "today" | "upcoming";

export type SessionConfidenceChange = "lower" | "unchanged" | "higher";
export type SessionPace = "too_slow" | "about_right" | "too_fast";
export type RenewalIntent = "likely" | "maybe" | "unlikely" | "not_ready";

export interface SessionFeedback {
  id: string;
  rating: number;
  confidenceChange: SessionConfidenceChange;
  pace: SessionPace;
  renewalIntent: RenewalIntent;
  note: string;
  submittedAt: string;
  updatedAt: string;
}

export interface RosterEntry {
  bookingId: string;
  learnerId: string;
  learnerName: string;
  // Null if that learner hasn't taken the placement quiz yet — see
  // lib/server/learnerQuiz/service.ts.
  learnerLevel: string | null;
  /** Learner-to-instructor feedback for this exact occurrence, if submitted. */
  feedback?: SessionFeedback | null;
}

/** One row per (slotIndex, date) — a group class with several learners is one row, multi-entry roster. */
export interface InstructorOccurrence {
  slotIndex: number;
  date: string; // "YYYY-MM-DD"
  day: string;
  start: number; // hour, 0-23
  end: number;
  fmt?: string;
  status: OccurrenceStatus;
  roster: RosterEntry[];
  /** The first roster entry's attendance mark; group classes should read per-entry via a future dedicated endpoint. */
  present: boolean | null;
}

export interface LearnerOccurrence {
  bookingId: string;
  slotIndex: number;
  date: string;
  day: string;
  start: number;
  end: number;
  fmt?: string;
  status: OccurrenceStatus;
  instructorId: string;
  instructorName: string;
  attendance: boolean | null;
  feedback: SessionFeedback | null;
  /** Server-authoritative result of timing and attendance checks for feedback on this occurrence. */
  feedbackEligible: boolean;
}

// getHostOccurrences reuses the same grouped-occurrence shape as
// instructors (roster entries keyed learnerId/learnerName even though the
// booker is called "seeker" on the host side) — see hostBookingService.ts.
export interface HostOccurrence {
  slotIndex: number;
  date: string;
  day: string;
  start: number;
  end: number;
  fmt?: string;
  status: OccurrenceStatus;
  roster: RosterEntry[];
}

export interface ClassNoteActionItem { text: string }
export interface ClassNoteView {
  instructorId: string;
  slotIndex: number;
  date: string;
  subject: string;
  canEdit: boolean;
  exists: boolean;
  published: boolean;
  summary: string;
  discussionPoints: string[];
  learnings: string[];
  actionItems: ClassNoteActionItem[];
  updatedAt: string | null;
}
export interface ClassNoteInput {
  summary?: string;
  discussionPoints?: string;
  learnings?: string;
  actionItems?: ClassNoteActionItem[];
  published?: boolean;
}
export interface ClassNoteListItem {
  slotIndex: number;
  date: string;
  published: boolean;
  hasContent: boolean;
  updatedAt: string;
}
export interface LearnerClassNote {
  instructorId: string;
  slotIndex: number;
  date: string;
  summary: string;
  updatedAt: string;
}

export interface JoinAccess {
  /** "8x8.vc" (JaaS), a self-hosted Jitsi domain, or "meet.jit.si". */
  domain: string;
  roomName: string;
  roomUrl: string;
  subject: string;
  isInstructor: boolean;
  /** Set only when JaaS is configured. */
  jwt: string | null;
  /** "jaas" | "self_hosted" | "public_demo" — the join page warns on "public_demo" (the ~5-minute cap on meet.jit.si). */
  mode: "jaas" | "self_hosted" | "public_demo";
}

export interface Payment {
  id: string;
  payerId: string;
  purpose: "registration_fee" | "instructor_booking" | "host_booking";
  amount: number;
  region: string;
  status: "completed" | "failed" | "refunded";
  provider: string;
  providerRef: string;
  commissionAmount: number | null;
  netAmount: number | null;
  createdAt: string;
}

export interface EarningsPayment {
  id: string;
  amount: number;
  commissionAmount: number;
  netAmount: number;
  region: string;
  createdAt: string;
  payerName: string;
}

export interface EarningsSummary {
  grossTotal: number;
  commissionTotal: number;
  netTotal: number;
  payments: EarningsPayment[];
}

// GET /messages/threads row — one per counterpart this user has ever
// exchanged a message with, most recently active first.
export interface MessageThread {
  counterpartId: string;
  counterpartName: string;
  lastMessage: string;
  lastMessageAt: string;
  lastMessageMine: boolean;
  unreadCount: number;
}

export interface DirectMessage {
  id: string;
  senderId: string;
  recipientId: string;
  body: string;
  readAt: string | null;
  createdAt: string;
}

export type ReportStatus = "open" | "reviewed" | "dismissed";

// GET /admin/reports row — the report triage queue's data source.
export interface MessageReport {
  id: string;
  reporterId: string;
  reporter: { displayName: string; email: string | null };
  reportedId: string;
  reported: { displayName: string; email: string | null };
  reason: string;
  status: ReportStatus;
  createdAt: string;
  reviewedAt: string | null;
  reviewedById: string | null;
}

export interface RevenueByMonth {
  /** "YYYY-MM" */
  month: string;
  gross: number;
  commission: number;
}

// GET /admin/analytics response — the admin analytics dashboard's data source.
export interface AnalyticsSummary {
  usersByRole: Record<Role, number>;
  learningLoop: {
    placementStarted: number;
    placementCompleted: number;
    placementCompletionRate: number | null;
    lessonDrafts: number;
    lessonOutcomesRecorded: number;
    lessonDraftsUsedOrLightlyAdapted: number;
    lessonAdoptionRate: number | null;
    practiceAssigned: number;
    practiceCompleted: number;
    practiceCompletionRate: number | null;
    practiceReviewed: number;
    practiceReviewRate: number | null;
    practiceFollowUps: number;
    foundationChecksCompleted: number;
    sessionFeedbackSubmitted: number;
    averageSessionRating: number | null;
    confidenceImproved: number;
    confidenceImprovementRate: number | null;
    paceAboutRight: number;
    paceFitRate: number | null;
    renewalInterested: number;
    renewalInterestRate: number | null;
  };
  revenue: {
    grossTotal: number;
    commissionTotal: number;
    netTotal: number;
    byMonth: RevenueByMonth[];
  };
  bookings: {
    instructorActive: number;
    instructorCancelled: number;
    hostActive: number;
    hostCancelled: number;
  };
  applications: {
    pending: number;
    approved: number;
    rejected: number;
    approvalRate: number | null;
  };
  reports: {
    open: number;
    resolved: number;
  };
}

// --- "Your day": the daily habit loop + weekly ladder ---

export interface DailyLoopSurface {
  key: "daily" | "curriculum" | "rush";
  label: string;
  href: string;
  doneToday: boolean;
  detail: string;
  cta: string;
}
export interface LadderEntry {
  rank: number;
  name: string;
  points: number;
  you: boolean;
}
export interface DailyLoop {
  date: string;
  surfaces: DailyLoopSurface[];
  loopComplete: boolean;
  loopStreak: number;
  seasonPoints: number;
  ladder: {
    rank: number | null;
    total: number;
    resetsOn: string;
    top: LadderEntry[];
  };
}

// --- Creator & classroom toolkit (feat/p0-differentiation item 12) ---

export interface PublicPuzzle {
  slug: string;
  title: string;
  prompt: string;
  contract: string;
  seat: BridgeSeat;
  seatLabel: string;
  role: "declarer" | "defender";
  yourHand: BridgeCard[];
  dummy: { seat: BridgeSeat; cards: BridgeCard[] } | null;
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  tricksPlayed: number;
  legalCardKeys: string[];
  solveCount: number;
  solvedCount: number;
  createdAt: string;
  /** Only present in the response to the creator. */
  bestCards?: string[];
}
export interface MyPuzzle {
  slug: string;
  title: string;
  source: string;
  contract: string;
  solveCount: number;
  solvedCount: number;
  createdAt: string;
}
export interface AssignedPuzzle {
  slug: string;
  title: string;
  contract: string;
  assignedBy: string;
  solved: boolean;
  createdAt: string;
}
export interface MyPuzzlesResponse {
  puzzles: MyPuzzle[];
  assigned: AssignedPuzzle[];
}

// --- Rush modes / speed drill (feat/p0-differentiation item 11; redesigned
// to whole-deal play from a mid-deal point instead of isolated positions) ---

export type RushMode = "declarer" | "defence";

export interface RushDecision {
  seat: BridgeSeat;
  cardKey: string;
  correct: boolean;
  bestCardKeys: string[];
  trick: number;
  /** False when every legal card scored the same double-dummy — no real
   *  choice, so "best" means nothing here. */
  mattered: boolean;
  /** Tricks this exact card gave away vs. the best legal one (0 if best). */
  lostTricks: number;
}

export interface RushDealView {
  positionId: string;
  dealNumber: number;
  band: number;
  contract: string;
  declarer: BridgeSeat;
  dummySeat: BridgeSeat;
  bottomSeat: BridgeSeat;
  /** Declarer mode: [declarer, dummy] — you play both, the real-bridge way.
   *  Defence mode: [West] — you alone. */
  learnerSeats: BridgeSeat[];
  hands: Partial<Record<BridgeSeat, BridgeCard[]>>;
  remaining: Partial<Record<BridgeSeat, number>>;
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  legalCardKeys: string[];
  turn: BridgeSeat | null;
  cardsToPlay: number;
  startedAt: string;
  secondsBudget: number;
  nsWon: number;
  ewWon: number;
}

export interface RushDealResult {
  positionId: string;
  dealNumber: number;
  band: number;
  contract: string;
  learnerSeats: BridgeSeat[];
  /** Every card you played this deal, in order — right/wrong + the
   *  double-dummy best card, shown once the deal is over. */
  decisions: RushDecision[];
  tricksWon: number;
  parTricks: number;
  points: number;
  finishedAt: string;
  /** Recap of the situation you were handed and how it played out. */
  handoffTrick: number;
  handoffHands: Record<BridgeSeat, BridgeCard[]>;
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
}

export interface RushState {
  sessionId: string;
  mode: RushMode;
  status: "in_progress" | "finished";
  score: number;
  correct: number;
  attempted: number;
  dealsPlayed: number;
  bestStreak: number;
  /** The deal on the table right now — null between deals (see `dealResult`) or once finished. */
  deal: RushDealView | null;
  /** Set once a deal ends, until you start the next one. */
  dealResult: RushDealResult | null;
}

export interface RushRating {
  mode: RushMode;
  rating: number;
  band: string;
  runs: number;
  dealsPlayed: number;
  accuracy: number;
}
export interface RushLanding {
  ratings: RushRating[];
  poolReady: { declarer: number; defence: number };
}

// --- Curriculum spine + spaced repetition (feat/p0-differentiation item 8) ---

export type PrincipleGrade = "again" | "hard" | "good" | "easy";

export interface PrincipleCardView {
  key: string;
  stage: string;
  statement: string;
  why: string;
  status: "new" | "learning" | "review" | "known";
  due: boolean;
  intervalDays: number;
  reps: number;
  lastGrade: PrincipleGrade | null;
  nextDueAt: string | null;
}

export interface CurriculumOverview {
  stages: Array<{
    key: string;
    title: string;
    blurb: string;
    principles: PrincipleCardView[];
    started: number;
    known: number;
    total: number;
  }>;
  summary: {
    total: number;
    started: number;
    known: number;
    dueNow: number;
    newAvailableToday: number;
    reviewStreak: number;
  };
}

export type PrincipleScene =
  | { kind: "hand"; cards: string }
  | { kind: "holdings"; suit: "S" | "H" | "D" | "C"; rows: { label: string; ranks: string }[] };

export interface ReviewCard {
  key: string;
  stage: string;
  statement: string;
  why: string;
  check: { question: string; options: string[]; correctIndex: number; explanation: string; scene?: PrincipleScene };
  kind: "new" | "due";
}
export interface ReviewQueue {
  cards: ReviewCard[];
  newRemaining: number;
}

// --- Partnerships (feat/p0-differentiation item 7) ---

export type PartnershipStatus = "pending" | "active" | "declined" | "ended";
export type AgreementState = "agreed" | "split" | "incomplete";

export interface PartnershipCardRow {
  key: string;
  topic: string;
  question: string;
  options: string[];
  /** My recorded answer index, or null. */
  mine: number | null;
  /** My partner's recorded answer index, or null. */
  theirs: number | null;
  /** The answer we've settled on together, or null. */
  agreed: number | null;
  state: AgreementState;
}

export interface PartnershipView {
  id: string;
  status: PartnershipStatus;
  role: "inviter" | "partner";
  me: { id: string; name: string };
  them: { id: string; name: string };
  awaitingTheirReply: boolean;
  awaitingMyReply: boolean;
  cardRevision: number;
  card: PartnershipCardRow[];
  summary: { agreed: number; split: number; incomplete: number; total: number };
}

// Async full-deal partnership practice.
export type PracticeMemberStatus = "not_started" | "in_progress" | "done";
export interface PartnershipPracticeSummary {
  id: string;
  kind: PartnershipPracticeKind;
  contract: string;
  themeLabel: string | null;
  createdAt: string;
  status: "in_progress" | "complete";
  yourStatus: PracticeMemberStatus;
  partnerStatus: PracticeMemberStatus;
  headline: string | null;
}
export interface PartnershipPracticeComparison {
  id: string;
  contract: string;
  parTricks: number;
  you: { name: string; tricksMade: number; tricksLost: number };
  partner: { name: string; tricksMade: number; tricksLost: number };
  agreement: { sameCard: number; bothOptimal: number; youOnly: number; partnerOnly: number; neither: number; gradedTricks: number };
  rows: Array<{ trick: number; seat: string; your: string; partner: string; best: string[]; note: string }>;
  headline: string;
}
/** The raw declarer-play view from soloDeclarerPlay (learner holds declarer + dummy). */
export interface SoloDeclarerStateView {
  status: "in_progress" | "complete";
  contract: string;
  youPlay: BridgeSeat[];
  declarer: BridgeSeat;
  dummy: BridgeSeat;
  parTricks: number;
  yourHand: BridgeCard[];
  dummyHand: BridgeCard[];
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  legalCardKeys: string[];
  turn: BridgeSeat | null;
  declarerWon: number;
  defenceWon: number;
  tricksPlayed: number;
  tricksMade: number | null;
  beatContract: boolean | null;
  playLog: Array<{ seat: BridgeSeat; card: BridgeCard }>;
}
export type PartnershipPracticeKind = "solo_declarer" | "coop_defence" | "coop_declarer";
export interface CoopView {
  role: "defence" | "declarer";
  status: "in_progress" | "complete";
  yourSeat: BridgeSeat;
  partnerSeat: BridgeSeat;
  turnSeat: BridgeSeat | null;
  turnIsYou: boolean;
  turnLabel: string;
  yourHand: BridgeCard[];
  /** Defence only: false until the opening lead — `otherHand.cards` (dummy) is empty while so. */
  dummyRevealed: boolean;
  otherHand: { seat: BridgeSeat; cards: BridgeCard[] };
  currentTrick: Array<{ seat: BridgeSeat; card: BridgeCard }>;
  tricks: Array<{ leader: BridgeSeat; cards: Array<{ seat: BridgeSeat; card: BridgeCard }>; winner?: BridgeSeat }>;
  legalCardKeys: string[];
  yourSideTricks: number;
  parTricks: number;
  tricksPlayed: number;
  result?: {
    sideTricks: number;
    parTricks: number;
    made: boolean;
    plays: Array<{ trick: number; seat: string; card: string; best: string[]; optimal: boolean }>;
  };
}
export interface PartnershipPracticeState {
  id: string;
  kind: PartnershipPracticeKind;
  mode: "play" | "waiting" | "comparison";
  contract: string;
  themeLabel: string | null;
  play?: SoloDeclarerStateView;
  coop?: CoopView;
  waitingFor?: string;
  comparison?: PartnershipPracticeComparison;
}
