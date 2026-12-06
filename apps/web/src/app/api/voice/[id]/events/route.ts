import { type CallEvent, calls, subscribe, tokenOk } from "@/server/voice/calls";

const HEARTBEAT_MS = 10_000;

/**
 * One call's stream to its page (Server-Sent Events): labels while a turn works, what was said back, cards, actions
 * for the page, the minutes and the end. A reconnect replays what the call has sent so far, so a card is never lost
 * to a dropped stream. The token from the session route authorises it (EventSource can't send headers).
 */
export async function GET(request: Request, ctx: RouteContext<"/api/voice/[id]/events">): Promise<Response> {
  const { id } = await ctx.params;
  const call = calls().get(id);
  if (!call || !tokenOk(call, new URL(request.url).searchParams.get("t")))
    return Response.json({ error: "not-found" }, { status: 404 });
  const encoder = new TextEncoder();
  let cleanup = () => {};
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      let open = true;
      const write = (text: string) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(text));
        } catch {
          cleanup();
        }
      };
      const send = (event: CallEvent) => write(`event: ${event.type}\ndata: ${JSON.stringify(event)}\n\n`);
      write("retry: 2000\n\n");
      for (const event of call.backlog) send(event);
      if (call.ready && !call.backlog.some((e) => e.type === "ready")) send({ type: "ready" });
      const unsubscribe = subscribe(call, (event) => {
        send(event);
        if (event.type === "ended") setTimeout(cleanup, 500);
      });
      const heartbeat = setInterval(() => write(`: ${Date.now()}\n\n`), HEARTBEAT_MS);
      cleanup = () => {
        if (!open) return;
        open = false;
        clearInterval(heartbeat);
        unsubscribe();
        try {
          controller.close();
        } catch {
          // closed by the client
        }
      };
      request.signal.addEventListener("abort", cleanup);
      if (call.ended) setTimeout(cleanup, 500);
    },
    cancel() {
      cleanup();
    },
  });
  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      "Content-Encoding": "none",
      "X-Accel-Buffering": "no",
    },
  });
}
