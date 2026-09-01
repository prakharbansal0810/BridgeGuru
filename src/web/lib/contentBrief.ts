// The standardised shape for an instructor's AI-polish brief, shown as a
// disclosure panel in the animation studio and lesson builder (ADR-020).
// Following it keeps the LLM output grounded and on-topic.

export const BRIEF_FIELDS: { label: string; hint: string }[] = [
  { label: "Who it's for", hint: "the level, and what they can already do" },
  { label: "The one idea", hint: "a single sentence — the thing they should leave with" },
  { label: "Your way in", hint: "the analogy, story or table example you'd open with" },
  { label: "The trap", hint: "the wrong instinct to name and correct" },
  { label: "The check", hint: "the question you'd ask to know it landed" },
];

export const SAMPLE_ANIMATION_BRIEF = `Who it's for: improvers who can count HCP but rush to play.
The one idea: in notrump, count your sure winners before you touch a card.
Your way in: a real 3NT dummy on screen — freeze, count aloud: 2 + 1 + 3 + 1 = 7.
The trap: grabbing the first trick you can and spending a card you needed later.
The check: "You have 7 winners and need 9 — what does your plan have to do?"`;

export const SAMPLE_LESSON_BRIEF = `Who it's for: a first-term improver who has played a few full hands.
The one idea: a defensive signal is information for partner, not a command.
Your way in: partner leads an ace, dummy has small cards — your high spot says "I like this suit".
The trap: reading every card partner plays as an instruction to do something.
The check: "Partner led the ♦A and you played the ♦8 — what were you telling them, and why?"`;
