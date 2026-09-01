import { z } from "zod";

// The request-shape guard for a full AnimationDocument, shared by the revise
// route and the JSON-import route. Structural bounds only — semantic checks
// (concept grounding, 15–120s total, …) live in validateAnimationDocument.

const seat = z.enum(["N", "E", "S", "W"]);

const dealSpec = z.object({
  hands: z.object({ N: z.array(z.string().max(6)), E: z.array(z.string().max(6)), S: z.array(z.string().max(6)), W: z.array(z.string().max(6)) }),
  level: z.number().int().min(1).max(7),
  strain: z.enum(["S", "H", "D", "C", "NT"]),
  declarer: seat,
  openingLeader: seat,
  play: z.array(z.object({ trick: z.number().int().min(1).max(13), seat, card: z.string().max(6) })).max(52),
  ddDeclarerTricks: z.number().int().min(0).max(13),
  checkpoints: z.array(z.object({ afterTrick: z.number().int().min(1).max(12), question: z.string().max(300), answer: z.string().max(600) })).max(8),
});

const scene = z.object({
  id: z.string().trim().min(1).max(80),
  type: z.enum(["title", "table", "cards", "auction", "explain", "prompt", "deal"]),
  durationSeconds: z.number().int().min(2).max(20),
  heading: z.string().trim().min(1).max(160),
  body: z.string().trim().min(1).max(1000),
  annotation: z.string().max(1000),
  items: z.array(z.string().max(100)).max(13),
  focusSeat: z.enum(["N", "E", "S", "W"]).optional(),
  deal: dealSpec.optional(),
});

export const animationDocumentSchema = z.object({
  schemaVersion: z.literal(1),
  conceptVersionId: z.string().trim().min(1).max(120),
  title: z.string().trim().min(1).max(160),
  teachingAngle: z.string().trim().min(3).max(500),
  scenes: z.array(scene).min(3).max(10),
});
