"use client";

import { deviceSettings } from "@/settings/store";

let context: AudioContext | null = null;

/**
 * A short rising two-note chime for a win (flows/trade.md: "sound if won", the Sounds setting). Made with Web Audio
 * rather than a file, so nothing is downloaded and it plays offline; silent when Sounds is off or the browser hasn't
 * let this page play audio yet (no click on it so far).
 */
export function playWin(): void {
  if (!deviceSettings.get().sounds || typeof window === "undefined") return;
  try {
    context ??= new AudioContext();
    if (context.state === "suspended") void context.resume();
    const start = context.currentTime + 0.02;
    // E6 then A6: a bright fourth, each a soft sine that fades out.
    for (const [i, hz] of [1318.5, 1760].entries()) {
      const at = start + i * 0.11;
      const osc = context.createOscillator();
      const gain = context.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(hz, at);
      gain.gain.setValueAtTime(0, at);
      gain.gain.linearRampToValueAtTime(0.08, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + 0.42);
      osc.connect(gain).connect(context.destination);
      osc.start(at);
      osc.stop(at + 0.45);
    }
  } catch {
    // No audio on this device: the toast says it all.
  }
}
