import { condition, VOICE } from "@kakehiki/core";
import { z } from "zod";
import { calls, startCall } from "@/server/voice/calls";
import { closeOrphans, voiceToday, whoIsTalking } from "@/server/voice/who";

const noStore = { "Cache-Control": "no-store" };

const startSchema = z.object({
  /** The browser's SDP offer (a few kilobytes; bounded so a bad client can't send megabytes upstream). */
  sdp: z.string().min(20).max(40_000),
  net: z.enum(["testnet", "mainnet"]),
  account: z
    .string()
    .regex(/^0\.0\.\d+$/)
    .nullable(),
  onScreen: z.string().uuid().nullable().default(null),
  hideAmounts: z.boolean().default(false),
  voice: z.enum(VOICE.voices).default(VOICE.voices[0]),
});

/** The day's minutes, so the panel can show what's left before a call starts. */
export async function GET(request: Request): Promise<Response> {
  const url = new URL(request.url);
  const net = url.searchParams.get("net") === "mainnet" ? "mainnet" : "testnet";
  const account = url.searchParams.get("account");
  const who = await whoIsTalking(request, net, account && /^0\.0\.\d+$/.test(account) ? account : null);
  const today = await voiceToday(who);
  return Response.json({ who: who.who, ...today }, { headers: noStore });
}

/**
 * Starts a voice call (S07 check 4): the browser's SDP offer in, GPT-Live's SDP answer out. The caller is whoever
 * this browser has proven (a connected wallet or a test account) or a visitor, each with the day's minutes. The key
 * stays here; the browser gets the answer, the call's id and a token for its stream.
 */
export async function POST(request: Request): Promise<Response> {
  const parsed = startSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "bad-request" }, { status: 400, headers: noStore });
  const body = parsed.data;
  const who = await whoIsTalking(request, body.net, body.account);
  await closeOrphans([...calls().keys()]).catch(() => {});
  const today = await voiceToday(who);
  if (today.usedS >= today.limitS) {
    const c = condition("voice-daily", body.net, { minutes: String(Math.round(today.limitS / 60)) });
    return Response.json(
      {
        error: "voice-daily",
        copy: c.copy,
        fix: who.who === "wallet" ? null : "connect",
        fixCopy: c.fixCopy,
        ...today,
      },
      { status: 429, headers: noStore },
    );
  }
  try {
    const { call, sdp } = await startCall({
      sdp: body.sdp,
      who,
      onScreen: body.onScreen,
      hideAmounts: body.hideAmounts,
      voice: body.voice,
      usedS: today.usedS,
      limitS: today.limitS,
    });
    return Response.json(
      {
        callId: call.id,
        token: call.token,
        sdp,
        usedS: today.usedS,
        limitS: today.limitS,
        allowS: call.allowS,
      },
      { headers: noStore },
    );
  } catch (error) {
    console.error("voice start", error instanceof Error ? error.message : error);
    return Response.json({ error: "voice-down" }, { status: 503, headers: noStore });
  }
}
