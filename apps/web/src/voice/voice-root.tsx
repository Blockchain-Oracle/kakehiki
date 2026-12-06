"use client";

import { condition, NETWORK_NAMES } from "@kakehiki/core";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { AudioLines } from "lucide-react";
import { usePathname } from "next/navigation";
import { useEffect, useMemo, useRef } from "react";
import type { AgentAnswer } from "@/agents/api";
import { VOICE_COPY as V } from "@/copy/voice";
import { IconButton } from "@/kit/icon-button";
import { Tooltip } from "@/kit/tooltip";
import { useHydrated } from "@/kit/use-hydrated";
import { deviceSettings, useDeviceSettings } from "@/settings/store";
import { alerts, notify } from "@/shell/alerts";
import { registerDraftCanceller, useNetworkSwitch } from "@/shell/network-switch";
import { useConnections } from "@/wallet/active-account";
import { liveCall, type PageContext, post, startVoice, voiceHandlers } from "./call";
import { cancelWaitingCards, listenOtherTabs, voiceActionDone } from "./cards";
import { useVoice, voice, voiceSupported } from "./store";
import { VoicePanel } from "./voice-panel";

const AGENT_PATH = /^\/agents\/([0-9a-f-]{36})/;

/** The page the person is on, as voice needs it: network, account, the agent on screen, Hide amounts. */
function usePageContext(): PageContext {
  const pathname = usePathname();
  const settings = useDeviceSettings();
  const { active } = useConnections();
  const { agentId } = useVoice();
  const onScreen = pathname.match(AGENT_PATH)?.[1] ?? agentId ?? null;
  return useMemo(
    () => ({
      net: settings.network,
      account: active?.accountId ?? null,
      onScreen,
      hideAmounts: settings.hideAmounts,
    }),
    [settings.network, active?.accountId, onScreen, settings.hideAmounts],
  );
}

/** Three suggestions that change with the page (flows/voice.md "Idle"). */
function useChips(onScreen: string | null): readonly string[] {
  const pathname = usePathname();
  const agent = useQuery({
    queryKey: ["agents", "one", onScreen],
    queryFn: async () => (await (await fetch(`/api/agents/${onScreen}`)).json()) as AgentAnswer,
    enabled: !!onScreen,
    staleTime: 60_000,
  });
  const name = agent.data?.agent?.name;
  if (onScreen && name) return V.chips.agent(name);
  if (pathname.startsWith("/agents")) return V.chips.agents;
  if (pathname.startsWith("/markets")) return V.chips.markets;
  if (pathname.startsWith("/borrow") || pathname.startsWith("/portfolio/borrow")) return V.chips.borrow;
  if (pathname.startsWith("/treasury")) return V.chips.treasury;
  if (pathname.startsWith("/portfolio")) return V.chips.portfolio;
  return V.chips.home;
}

/**
 * Voice, mounted once in the shell: the panel, and what ties a call to the page around it. A page change keeps the
 * call and tells it which agent is on screen; a network switch cancels waiting cards (nothing was sent) and moves the
 * call to the new network; a critical alert stops speech; a card shown while the panel is closed becomes a toast.
 */
export function VoiceRoot() {
  const ctx = usePageContext();
  const chips = useChips(ctx.onScreen);
  const v = useVoice();
  const { requestSwitch } = useNetworkSwitch();
  const queryClient = useQueryClient();

  useEffect(() => {
    voiceHandlers.network = (net) => requestSwitch(net);
    voiceHandlers.refresh = () => void queryClient.invalidateQueries();
    voiceHandlers.cardShown = (card) => {
      if (voice.get().open) return;
      notify({
        title: V.cards.toast,
        body: card.title,
        action: { label: V.cards.open, run: () => voice.set({ open: true }) },
      });
    };
  }, [requestSwitch, queryClient]);

  useEffect(() => listenOtherTabs(), []);
  useEffect(
    () =>
      registerDraftCanceller(() =>
        cancelWaitingCards(NETWORK_NAMES[deviceSettings.get().network === "testnet" ? "mainnet" : "testnet"]),
      ),
    [],
  );

  // The live call follows the page: the agent on screen, Hide amounts, the network and account.
  useEffect(() => {
    const live = liveCall();
    if (live) void post(live, { action: "page", ...ctx }).catch(() => {});
  }, [ctx]);

  // A "Switch to Mainnet" card is done once the switch lands.
  useEffect(() => {
    if (ctx.net === "mainnet") voiceActionDone("mainnet", { result: V.said.done });
  }, [ctx.net]);

  // Opening the panel reads the day's minutes, so what's left shows before a call and a used-up day says so at once
  // (with its fix) instead of after Start; a new day or a connected wallet lifts it again.
  useEffect(() => {
    if (!v.open || liveCall()) return;
    let gone = false;
    const q = new URLSearchParams({ net: ctx.net, ...(ctx.account ? { account: ctx.account } : {}) });
    void fetch(`/api/voice?${q}`)
      .then((r) => (r.ok ? r.json() : null))
      .then(
        (
          d: {
            usedS: number;
            limitS: number;
            copy?: string;
            fix?: string | null;
            fixCopy?: string | null;
          } | null,
        ) => {
          if (!d || gone || liveCall()) return;
          const phase = voice.get().phase;
          if (d.usedS >= d.limitS && d.copy)
            voice.set({
              usedS: d.usedS,
              limitS: d.limitS,
              ...(phase === "idle" || phase === "ended" || phase === "limit"
                ? {
                    phase: "limit",
                    error: d.copy,
                    fix: d.fix ? { fix: d.fix, fixCopy: d.fixCopy ?? null } : null,
                  }
                : {}),
            });
          else
            voice.set({
              usedS: d.usedS,
              limitS: d.limitS,
              ...(phase === "limit" ? { phase: "idle", error: null, fix: null } : {}),
            });
        },
      )
      .catch(() => {});
    return () => {
      gone = true;
    };
  }, [v.open, ctx.net, ctx.account]);

  // "Talk to {name}" opens the panel and starts the call.
  useEffect(() => {
    if (v.open && v.autostart) {
      voice.set({ autostart: false });
      void startVoice(ctx);
    }
  }, [v.open, v.autostart, ctx]);

  // A critical alert (a loan near liquidation) stops speech and says why.
  const seen = useRef<Set<string>>(new Set());
  useEffect(
    () =>
      alerts.subscribe(() => {
        for (const alert of alerts.get().alerts) {
          if (!alert.critical || seen.current.has(alert.id)) continue;
          seen.current.add(alert.id);
          const live = liveCall();
          if (live && Date.now() - alert.at < 10_000) void post(live, { action: "alert" }).catch(() => {});
        }
      }),
    [],
  );

  return <VoicePanel ctx={ctx} chips={chips} />;
}

/** The orb in the nav, left of the bell; a live dot while a call is on. Without WebRTC it says why instead. */
export function VoiceOrbButton() {
  const v = useVoice();
  const hydrated = useHydrated();
  const live =
    v.phase === "listening" || v.phase === "thinking" || v.phase === "speaking" || v.phase === "connecting";
  if (hydrated && !voiceSupported())
    return (
      <Tooltip content={condition("voice-unsupported", "testnet").copy}>
        <IconButton
          label={V.orbTitle}
          data-tour="talk"
          aria-disabled="true"
          className="opacity-50"
          onClick={() => voice.set({ open: true, phase: "unsupported" })}
        >
          <AudioLines />
        </IconButton>
      </Tooltip>
    );
  return (
    <IconButton
      label={V.orbTitle}
      data-tour="talk"
      data-popup-open={v.open ? "" : undefined}
      onClick={() => voice.set((s) => ({ open: !s.open }))}
    >
      <AudioLines />
      {live ? (
        <span className="absolute top-2 right-2 size-2.5 rounded-full bg-accent1 md:top-1.5 md:right-1.5" />
      ) : null}
    </IconButton>
  );
}

/** "Talk to {name}" on an agent's home. */
export function openVoiceFor(agentId: string): void {
  voice.set({ open: true, agentId, autostart: !liveCall() });
}
