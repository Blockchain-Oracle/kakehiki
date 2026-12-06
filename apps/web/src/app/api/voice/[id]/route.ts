import { z } from "zod";
import { VOICE_COPY } from "@/copy/voice";
import { calls, cardOutcome, endCall, interrupt, nudge, setPage, tokenOk } from "@/server/voice/calls";

const noStore = { "Cache-Control": "no-store" };

const bodySchema = z.discriminatedUnion("action", [
  z.object({
    action: z.literal("page"),
    onScreen: z.string().uuid().nullable(),
    hideAmounts: z.boolean(),
    net: z.enum(["testnet", "mainnet"]),
    account: z
      .string()
      .regex(/^0\.0\.\d+$/)
      .nullable(),
  }),
  z.object({ action: z.literal("nudge") }),
  z.object({ action: z.literal("end"), reason: z.enum(["hangup", "error", "network"]).default("hangup") }),
  z.object({ action: z.literal("alert") }),
  z.object({
    action: z.literal("card"),
    cardId: z.string().uuid(),
    state: z.enum(["done", "cancelled", "failed"]),
    result: z.string().max(200).nullable().default(null),
    href: z
      .string()
      .max(300)
      .regex(/^(https:\/\/|\/)/)
      .nullable()
      .default(null),
  }),
]);

/**
 * What the page tells a live call: the page it's on (the agent on screen, Hide amounts), "I'm here", a card's
 * outcome, a critical alert that should stop speech, or hang up. The call's token (header) authorises it.
 */
export async function POST(request: Request, ctx: RouteContext<"/api/voice/[id]">): Promise<Response> {
  const { id } = await ctx.params;
  const call = calls().get(id);
  if (!call || !tokenOk(call, request.headers.get("x-voice-token")))
    return Response.json({ error: "not-found" }, { status: 404, headers: noStore });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const body = parsed.data;
  switch (body.action) {
    case "page":
      setPage(call, body);
      break;
    case "nudge":
      nudge(call);
      break;
    case "alert":
      interrupt(call, VOICE_COPY.said.alert);
      break;
    case "card": {
      const card = cardOutcome(call, body.cardId, body.state, body.result, body.href);
      return Response.json({ card }, { headers: noStore });
    }
    case "end":
      await endCall(call, body.reason);
      break;
  }
  return Response.json({ ok: true }, { headers: noStore });
}
