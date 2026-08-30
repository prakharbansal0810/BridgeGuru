import { NextRequest } from "next/server";
import { requireAuth } from "@/lib/server/session";
import { getPractice } from "@/lib/server/partnership/partnershipPractice";
import { subscribePractice } from "@/lib/server/partnership/practiceEvents";

export const dynamic = "force-dynamic";

// GET /api/partnership/practice/:id/stream — a Server-Sent Events stream of
// the practice state. Pushes on every move (in-process event) and re-checks
// the DB every 4s as a same-replica-independent fallback. Replaces the
// client poll for the live co-op board.
export async function GET(req: NextRequest, ctx: { params: Promise<{ id: string }> }) {
  const session = await requireAuth(req).catch(() => null);
  if (!session) return new Response("Unauthorized", { status: 401 });
  const { id } = await ctx.params;

  // Validate access + get a first snapshot before opening the stream.
  let last: string;
  try {
    last = JSON.stringify(await getPractice(session.user.id, id));
  } catch {
    return new Response("Not found", { status: 404 });
  }

  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let closed = false;
      const send = (obj: unknown) => {
        if (closed) return;
        controller.enqueue(encoder.encode(`data: ${JSON.stringify(obj)}\n\n`));
      };

      send({ practice: JSON.parse(last) });

      const pushIfChanged = async () => {
        try {
          const state = await getPractice(session.user.id, id);
          const s = JSON.stringify(state);
          if (s !== last) {
            last = s;
            send({ practice: state });
          }
        } catch {
          /* deal gone / access revoked — let the poll/heartbeat carry on */
        }
      };

      const unsub = subscribePractice(id, () => void pushIfChanged());
      const poll = setInterval(() => void pushIfChanged(), 4000);
      const heartbeat = setInterval(() => {
        if (!closed) controller.enqueue(encoder.encode(`: ping\n\n`));
      }, 20000);

      const close = () => {
        if (closed) return;
        closed = true;
        unsub();
        clearInterval(poll);
        clearInterval(heartbeat);
        try { controller.close(); } catch { /* already closed */ }
      };
      req.signal.addEventListener("abort", close);
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
    },
  });
}
