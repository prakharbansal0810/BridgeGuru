import "server-only";
import { EventEmitter } from "node:events";

// A tiny in-process pub/sub for live co-op practice: when a partner plays a
// card, the SSE stream for that practice pushes the new state to the other
// partner (and any spectator) immediately. Single-replica: a mutation on
// replica A won't wake a stream on replica B — the stream also re-checks
// the DB on a short interval, so cross-replica still converges within a few
// seconds (Postgres LISTEN/NOTIFY is the swap if this ever runs multi-replica).

const bus = new EventEmitter();
bus.setMaxListeners(0); // one listener per open stream; don't warn

export function emitPracticeChange(practiceId: string): void {
  bus.emit(practiceId);
}

/** Subscribe to changes for one practice. Returns an unsubscribe fn. */
export function subscribePractice(practiceId: string, onChange: () => void): () => void {
  bus.on(practiceId, onChange);
  return () => bus.off(practiceId, onChange);
}
