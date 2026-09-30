import "server-only";
import { logger } from "./logger";

// The one place this app talks to the Anthropic Messages API — the tech
// spec's "LLM access only through an internal AI gateway". Plain fetch, no
// SDK: the REST surface we use is one POST, and fetch is what the tests stub.
//
// Returns a result instead of throwing so each caller keeps its own failure
// policy: deal commentary silently keeps its rule-based prose
// (bridge/llmCommentary.ts), while button-initiated content polish turns a
// failure into a user-facing HttpError (content/aiPolish.ts). Callers still
// own grounding — validating the model's output before anything reaches a
// learner is their job, not this module's.

const API_URL = "https://api.anthropic.com/v1/messages";
// Haiku, not Sonnet: every current use turns already-computed, grounded
// facts into constrained prose — not open-ended reasoning. Confirmed live:
// Sonnet 5 spent its entire token budget on an internal "thinking" block
// before emitting any answer (stop_reason "max_tokens", zero usable text)
// even at max_tokens 16000, making one deal's analysis take 50s+; Haiku is
// the latency/cost tier and doesn't show that runaway-thinking behaviour on
// tasks this constrained. Changing it is a product decision, not a refactor.
export const LLM_MODEL = "claude-haiku-4-5-20251001";

export interface LlmUsage { model: string; inputTokens: number; outputTokens: number }

export type LlmFailure = "not_configured" | "unreachable" | "http_error" | "empty";

export type LlmResult =
  | { ok: true; text: string; usage: LlmUsage }
  | { ok: false; failure: LlmFailure };

/** Whether an API key is set — lets callers skip building a prompt at all. */
export function llmConfigured(): boolean {
  return !!process.env.ANTHROPIC_API_KEY;
}

/**
 * Send one user prompt and return the first text block of the reply.
 * `purpose` tags the log lines so a failure is traceable to its feature.
 */
export async function completeText(purpose: string, prompt: string, maxTokens: number): Promise<LlmResult> {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  if (!apiKey) return { ok: false, failure: "not_configured" };

  let res: Response;
  try {
    res = await fetch(API_URL, {
      method: "POST",
      headers: { "content-type": "application/json", "x-api-key": apiKey, "anthropic-version": "2023-06-01" },
      body: JSON.stringify({ model: LLM_MODEL, max_tokens: maxTokens, messages: [{ role: "user", content: prompt }] }),
    });
  } catch (err) {
    logger.warn({ err, purpose }, "LLM request errored");
    return { ok: false, failure: "unreachable" };
  }
  if (!res.ok) {
    logger.warn({ status: res.status, purpose }, "LLM request failed");
    return { ok: false, failure: "http_error" };
  }

  const body = await res.json().catch(() => null);
  // Don't assume content[0] is the text block — a "thinking" block (or any
  // other content type) can legitimately come first.
  const blocks: { type?: string; text?: string }[] = Array.isArray(body?.content) ? body.content : [];
  const text = blocks.find((b) => typeof b?.text === "string")?.text;
  if (typeof text !== "string" || !text.trim()) {
    logger.warn({ purpose, stopReason: body?.stop_reason, blockTypes: blocks.map((b) => b?.type) }, "LLM response had no text");
    return { ok: false, failure: "empty" };
  }
  return {
    ok: true,
    text,
    usage: {
      model: LLM_MODEL,
      inputTokens: Number(body?.usage?.input_tokens) || 0,
      outputTokens: Number(body?.usage?.output_tokens) || 0,
    },
  };
}
