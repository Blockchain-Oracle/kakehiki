import { z } from "zod";
import { calls, keep, tokenOk } from "@/server/voice/calls";
import { planTurn, runTurn } from "@/server/voice/turn";
import { whoIsTalking } from "@/server/voice/who";

const noStore = { "Cache-Control": "no-store" };

const bodySchema = z.object({
  text: z.string().trim().min(1).max(400),
  net: z.enum(["testnet", "mainnet"]),
  account: z
    .string()
    .regex(/^0\.0\.\d+$/)
    .nullable(),
  onScreen: z.string().uuid().nullable().default(null),
  hideAmounts: z.boolean().default(false),
  history: z
    .array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(1200) }))
    .max(12)
    .default([]),
  /** When a call is live, the typed turn joins its conversation and waits its turn. */
  callId: z.string().uuid().nullable().default(null),
});

/** Typed turns per address per minute (facts cost a few reads; questions to an agent have their own caps). */
const PER_MINUTE = 20;
const recent = new Map<string, number[]>();

/**
 * A typed turn in the voice panel: the same reading, facts, cards and agent brain as a spoken one, answered as text.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const body = parsed.data;
  const who = await whoIsTalking(request, body.net, body.account);
  const now = Date.now();
  const times = (recent.get(who.ipHash) ?? []).filter((t) => now - t < 60_000);
  if (times.length >= PER_MINUTE)
    return Response.json({ error: "rate-limited" }, { status: 429, headers: noStore });
  times.push(now);
  recent.set(who.ipHash, times);
  if (recent.size > 5_000) recent.clear();

  const call = body.callId ? calls().get(body.callId) : undefined;
  const live = call && !call.ended && tokenOk(call, request.headers.get("x-voice-token")) ? call : null;
  const run = async () => {
    const { intent, label } = await planTurn(body.text, who);
    const result = await runTurn(body.text, intent, {
      who,
      onScreen: body.onScreen,
      hideAmounts: body.hideAmounts,
      history: live ? live.history.slice(-6) : body.history.slice(-6),
    });
    if (live) {
      live.history.push({ role: "user", text: body.text }, { role: "assistant", text: result.say });
      if (result.card) live.cards.set(result.card.id, result.card);
    }
    await keep(who, live?.id ?? null, "text", body.text, result);
    return { label, ...result };
  };
  try {
    // A live call's turns run one at a time, typed or spoken.
    const result = live
      ? await new Promise<Awaited<ReturnType<typeof run>>>((resolve, reject) => {
          live.queue = live.queue.then(() => run().then(resolve, reject));
        })
      : await run();
    return Response.json(result, { headers: noStore });
  } catch (error) {
    console.error("voice text", error);
    return Response.json({ error: "voice-down" }, { status: 503, headers: noStore });
  }
}
