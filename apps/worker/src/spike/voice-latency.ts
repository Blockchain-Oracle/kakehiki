/**
 * S00 spike: how fast GPT-Live answers with our own agent turn behind it (client delegation).
 *
 * Streams a spoken question (raw mono PCM16 at 24 kHz) at real-time pace, then keeps sending silence
 * like an open microphone. When GPT-Live delegates, our backend answers the way the product will:
 * the latest price is already loaded, one `gpt-6-luna` call phrases the answer, and the result goes
 * back as `session.commentary.append`. Prints a timeline from the end of speech.
 * Mode "model" phrases the answer with one model call; mode "facts" returns the fact itself and lets
 * GPT-Live phrase it. Output audio flows the whole time (silence included), so speech is detected by
 * loudness.
 *
 * Usage: tsx src/spike/voice-latency.ts <question.pcm> <model|facts> [answer audio out.pcm]
 */
import { readFileSync, writeFileSync } from "node:fs";
import { SUPRA_PAIRS } from "@kakehiki/core";
import { fetchSupraProof, observationToNumber } from "@kakehiki/hedera";
import OpenAI from "openai";
import { LiveWS } from "openai/resources/live/ws";

const QUESTION = process.argv[2];
const MODE = process.argv[3];
const ANSWER_OUT = process.argv[4];
if (!QUESTION || (MODE !== "model" && MODE !== "facts")) {
  throw new Error("usage: voice-latency.ts <question.pcm> <model|facts> [answer.pcm]");
}

const BYTES_PER_MS = 48; // 24,000 samples a second × 2 bytes
const CHUNK_MS = 40;
const ACK_DELAY_MS = 800;
const QUIET_AFTER_ANSWER_MS = 2_500;
/** Mean absolute sample value above which a 24 kHz PCM16 chunk counts as voice, not silence. */
const VOICE_LEVEL = 400;
const GIVE_UP_MS = 60_000;
const BACKEND_MODEL = "gpt-6-luna";

const speech = readFileSync(QUESTION);
const silence = Buffer.alloc(CHUNK_MS * BYTES_PER_MS);
const openai = new OpenAI();

// Facts loaded up front, as the product keeps the latest price in memory.
const proof = await fetchSupraProof("testnet", [SUPRA_PAIRS.BTC]);
const btc = proof.observations.find((o) => o.pair === SUPRA_PAIRS.BTC);
if (!btc) throw new Error("no BTC in the proof");
const btcFact = `BTC/USD on the Supra oracle: ${observationToNumber(btc).toFixed(2)} at ${new Date(btc.timestampMs).toISOString()}`;

let speechEndMs = 0;
let commentarySentMs = 0;
let lastAnswerAudioMs = 0;
const firsts = new Map<string, number>();
const timeline: string[] = [];
const inputText: string[] = [];
const outputText: string[] = [];
const answerAudio: Buffer[] = [];

const since = () => (speechEndMs ? Date.now() - speechEndMs : -1);
const mark = (label: string, detail = "") => {
  if (!firsts.has(label)) firsts.set(label, since());
  timeline.push(`${String(since()).padStart(6)} ms  ${label}${detail ? `  ${detail}` : ""}`);
};

const ws = new LiveWS(openai);
let offset = 0;
let streamer: NodeJS.Timeout | undefined;

ws.socket.on("open", () => {
  ws.send({
    type: "session.start",
    event_id: "start",
    session: {
      model: "gpt-live-1.1",
      instructions:
        "You are Kakehiki's voice. Be brief. For any question about prices, rounds, positions or agents, delegate to the backend and never guess a number.",
      audio: { format: { type: "audio/pcm", rate: 24000 }, output: { voice: "marin" } },
      delegation: { type: "client", acknowledgement_delay_ms: ACK_DELAY_MS },
    },
  });
});

function loudness(pcm: Buffer): number {
  let sum = 0;
  const samples = Math.floor(pcm.length / 2);
  for (let i = 0; i < samples; i++) sum += Math.abs(pcm.readInt16LE(i * 2));
  return samples ? sum / samples : 0;
}

async function answer(delegationId: string) {
  const asked = inputText.join("").trim();
  const started = Date.now();
  if (MODE === "facts") {
    const content = `${btcFact}. Say the price rounded to the dollar.`;
    mark("backend turn done", `${Date.now() - started} ms, no model call`);
    ws.send({ type: "session.commentary.append", event_id: "answer", delegation_id: delegationId, content });
    commentarySentMs = Date.now();
    mark("commentary sent");
    return;
  }
  const response = await openai.responses.create({
    model: BACKEND_MODEL,
    reasoning: { effort: "low" },
    instructions:
      "You answer for a trading app's voice assistant. One short spoken sentence, numbers rounded sensibly, no markdown.",
    input: `The user asked: "${asked}". Facts: ${btcFact}.`,
  });
  mark("backend turn done", `${Date.now() - started} ms in ${BACKEND_MODEL}: "${response.output_text}"`);
  ws.send({
    type: "session.commentary.append",
    event_id: "answer",
    delegation_id: delegationId,
    content: response.output_text,
  });
  commentarySentMs = Date.now();
  mark("commentary sent");
}

let closing = false;
const finish = () => {
  if (closing) return;
  closing = true;
  if (streamer) clearInterval(streamer);
  ws.send({ type: "session.close" });
};
const giveUp = setTimeout(finish, GIVE_UP_MS);

ws.on("event", (event) => {
  switch (event.type) {
    case "session.started":
      streamer = setInterval(() => {
        if (offset < speech.length) {
          const end = Math.min(offset + silence.length, speech.length);
          ws.send({
            type: "session.input_audio.append",
            audio: speech.subarray(offset, end).toString("base64"),
          });
          offset = end;
          if (offset >= speech.length) {
            speechEndMs = Date.now();
            mark("end of speech");
          }
        } else {
          ws.send({ type: "session.input_audio.append", audio: silence.toString("base64") });
        }
      }, CHUNK_MS);
      break;
    case "session.input_transcript.delta":
      inputText.push(event.delta);
      mark("input transcript", JSON.stringify(event.delta));
      break;
    case "session.delegation.created":
      mark("delegation created", event.delegation.target);
      void answer(event.delegation.id).catch((error) => {
        console.error("backend failed:", error);
        finish();
      });
      break;
    case "session.output_audio.delta": {
      const pcm = Buffer.from(event.delta, "base64");
      const voiced = loudness(pcm) > VOICE_LEVEL;
      if (voiced && speechEndMs && !firsts.has("first voice")) mark("first voice");
      if (commentarySentMs) {
        answerAudio.push(pcm);
        if (voiced) {
          if (!firsts.has("answer voice starts")) mark("answer voice starts");
          lastAnswerAudioMs = Date.now();
        }
      }
      break;
    }
    case "session.output_transcript.delta":
      if (outputText.length === 0 || (commentarySentMs && !firsts.has("answer transcript"))) {
        mark(commentarySentMs ? "answer transcript" : "first output transcript", JSON.stringify(event.delta));
      }
      outputText.push(event.delta);
      break;
    case "session.commentary.appended":
      mark("commentary appended (ack)");
      break;
    case "session.closed":
      clearTimeout(giveUp);
      console.log(timeline.join("\n"));
      console.log(`\nheard: "${inputText.join("").trim()}"`);
      console.log(`said:  "${outputText.join("").trim()}"`);
      console.log(`usage: ${JSON.stringify(event.usage)}`);
      if (ANSWER_OUT && answerAudio.length) writeFileSync(ANSWER_OUT, Buffer.concat(answerAudio));
      ws.close();
      break;
    default:
      if (event.type === "error") console.error(JSON.stringify(event));
  }
  if (lastAnswerAudioMs && Date.now() - lastAnswerAudioMs > QUIET_AFTER_ANSWER_MS) finish();
});

// The answer's audio ends when no new audio arrives for a while; check between events too.
setInterval(() => {
  if (lastAnswerAudioMs && Date.now() - lastAnswerAudioMs > QUIET_AFTER_ANSWER_MS) finish();
}, 500).unref();
ws.on("error", (error) => console.error("ws error:", error.message));
