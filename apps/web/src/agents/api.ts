"use client";

/**
 * The agents' API from the browser, and the React Query hooks every agent screen shares. Reads are public; writes need
 * the owner's sign-in cookie (`wallet/owner-session.ts`) and answer a refusal code the screens say in words.
 */
import type { AgentDraft, AgentKind, Network } from "@kakehiki/core";
import { useInfiniteQuery, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Budget } from "@/server/agent-actions";
import type {
  AgentStats,
  AgentView,
  AskView,
  BoardRow,
  BoardWindow,
  DecisionDetail,
  DecisionView,
  MemoryItem,
  ThinkingPaid,
} from "@/server/agents";
import type { JobView } from "@/server/jobs";

export type {
  AgentStats,
  AgentView,
  AskView,
  BoardRow,
  BoardWindow,
  Budget,
  DecisionDetail,
  DecisionView,
  JobView,
  MemoryItem,
  ThinkingPaid,
};

/** A refused request: its code (`agent-name-taken`, `sign-in-needed`…) and the values its copy fills in. */
export class AgentRefusal extends Error {
  constructor(
    readonly code: string,
    readonly params: Record<string, unknown>,
    readonly status: number,
  ) {
    super(code);
  }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, {
    cache: "no-store",
    ...init,
    headers: init?.body ? { "content-type": "application/json", ...init.headers } : init?.headers,
  });
  const body = (await response.json().catch(() => ({}))) as Record<string, unknown>;
  if (!response.ok) {
    const { error, ...params } = body;
    throw new AgentRefusal(String(error ?? `http-${response.status}`), params, response.status);
  }
  return body as T;
}

const json = (value: unknown) => JSON.stringify(value);

export interface BoardAnswer {
  kind: AgentKind;
  window: BoardWindow;
  /** A past season it was read for; null for the window as it is now. */
  season?: number | null;
  rows: BoardRow[];
}

export interface MineAnswer {
  owners: { net: Network; accountId: string; evmAddress: string | null }[];
  agents: BoardRow[];
  asks: AskView[];
}

export interface AgentAnswer {
  agent: AgentView;
  stats: AgentStats | undefined;
  copy: Partial<AgentDraft>;
  isOwner: boolean;
  asks: AskView[];
  /** Its thinking paid to the House, by day (R55). */
  thinking: ThinkingPaid[];
}

export interface TestRead {
  id: string;
  state: "waiting" | "running" | "done" | "failed";
  result: TestReadResult | null;
  error: string | null;
  costUsd: number | null;
  atMs: number;
}

/** The shapes the worker's test read stores (mirrors `@kakehiki/agents`' Verdict, Ruling and Usage). */
export interface TestReadResult {
  atMs: number;
  saw: {
    assets: {
      asset: string;
      price: number;
      ms: number;
      move5mBps: number;
      move15mBps: number;
      move60mBps: number;
    }[];
    series: {
      asset: string;
      cadence: "5m" | "15m";
      startS: number;
      closesS: number;
      up: number;
      down: number;
    }[];
    headlines: { id: string; source: string; title: string; link: string; publishedMs: number }[];
    triggers: (
      | { kind: "headline"; asset: string; headlineId: string }
      | { kind: "move"; asset: string; bps: number }
      | { kind: "owner" }
      | { kind: "schedule" }
    )[];
  };
  verdict: {
    action: "call" | "hold";
    asset: string | null;
    cadence: "5m" | "15m" | null;
    side: "up" | "down" | null;
    stakeUsd: number | null;
    chance: number;
    why: string;
    headlines: string[];
    rejected: string[];
  };
  ruling: {
    outcome: "act" | "hold" | "blocked" | "asked";
    condition: string | null;
    checks: {
      name: string;
      limit: string;
      value: string;
      pass: boolean;
      enforcer: "hedera" | "contract" | "gate" | "house";
    }[];
    call: {
      asset: string;
      cadence: "5m" | "15m";
      side: "up" | "down";
      stakeUsd: number;
      price: number;
      startS: number;
    } | null;
    why: string;
  };
  usage: {
    model: string;
    effort: string;
    inputTokens: number;
    cachedTokens: number;
    outputTokens: number;
    costUsd: number;
    ms: number;
  };
}

export const agentKeys = {
  board: (net: Network, kind: AgentKind, window: BoardWindow, season: number | null = null) =>
    ["agents", net, "board", kind, window, season] as const,
  mine: (net: Network) => ["agents", net, "mine"] as const,
  one: (id: string) => ["agent", id] as const,
  budget: (id: string) => ["agent", id, "budget"] as const,
  job: (id: string) => ["agent", id, "job"] as const,
  decisions: (id: string, outcome: string) => ["agent", id, "decisions", outcome] as const,
  decision: (id: string, n: number) => ["agent", id, "decision", n] as const,
  memory: (id: string) => ["agent", id, "memory"] as const,
};

export function useAgentBoard(
  net: Network,
  kind: AgentKind,
  window: BoardWindow,
  initial?: BoardAnswer,
  season: number | null = null,
) {
  return useQuery({
    queryKey: agentKeys.board(net, kind, window, season),
    queryFn: () =>
      call<BoardAnswer>(
        `/api/agents?net=${net}&kind=${kind}&window=${window}${season !== null ? `&season=${season}` : ""}`,
      ),
    initialData: initial,
    refetchInterval: 30_000,
  });
}

export function useMyAgents(net: Network, enabled = true) {
  return useQuery({
    queryKey: agentKeys.mine(net),
    queryFn: () => call<MineAnswer>(`/api/agents?net=${net}&mine=1`),
    refetchInterval: 10_000,
    enabled,
  });
}

/** One agent; while it publishes it is read every 2 s so its steps tick as the worker takes them. */
export function useAgent(id: string, initial?: AgentAnswer | null) {
  return useQuery({
    queryKey: agentKeys.one(id),
    queryFn: () => call<AgentAnswer>(`/api/agents/${id}`),
    initialData: initial ?? undefined,
    refetchInterval: (query) => (query.state.data?.agent.state === "publishing" ? 2_000 : 15_000),
  });
}

/** A Smart DCA agent's plan or an Order manager's orders, as the contracts have them. */
export function useJob(id: string, enabled: boolean) {
  return useQuery({
    queryKey: agentKeys.job(id),
    queryFn: () => call<JobView>(`/api/agents/${id}/job`),
    enabled,
    refetchInterval: 15_000,
  });
}

export function useBudget(id: string, enabled: boolean) {
  return useQuery({
    queryKey: agentKeys.budget(id),
    queryFn: () => call<Budget>(`/api/agents/${id}/budget`),
    enabled,
    refetchInterval: 20_000,
  });
}

export function useDecisions(id: string, outcome: DecisionView["outcome"] | "all") {
  return useInfiniteQuery({
    queryKey: agentKeys.decisions(id, outcome),
    queryFn: ({ pageParam }) =>
      call<{ rows: DecisionView[] }>(
        `/api/agents/${id}/decisions?${new URLSearchParams({
          ...(pageParam ? { before: String(pageParam) } : {}),
          ...(outcome !== "all" ? { outcome } : {}),
        })}`,
      ),
    initialPageParam: 0,
    getNextPageParam: (last) => (last.rows.length < 40 ? undefined : last.rows[last.rows.length - 1]?.n),
    refetchInterval: 15_000,
  });
}

export function useDecision(
  id: string,
  n: number,
  initial?: { agent: AgentView; decision: DecisionDetail } | null,
) {
  return useQuery({
    queryKey: agentKeys.decision(id, n),
    queryFn: () => call<{ agent: AgentView; decision: DecisionDetail }>(`/api/agents/${id}/decisions/${n}`),
    initialData: initial ?? undefined,
    refetchInterval: (query) =>
      query.state.data?.decision.outcome === "act" && query.state.data.decision.executionSeq === null
        ? 3_000
        : false,
  });
}

export function useMemory(id: string) {
  return useQuery({
    queryKey: agentKeys.memory(id),
    queryFn: () => call<{ items: MemoryItem[] }>(`/api/agents/${id}/memory`),
  });
}

/** Owner controls; each refreshes the agent and the owner's list. */
export function useAgentControl(id: string, net: Network) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      call<{ ok: true }>(`/api/agents/${id}`, { method: "PATCH", body: json(body) }),
    onSettled: () => {
      void queryClient.invalidateQueries({ queryKey: agentKeys.one(id) });
      void queryClient.invalidateQueries({ queryKey: agentKeys.mine(net) });
    },
  });
}

export function useMemoryEdit(id: string) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      call<{ items: MemoryItem[] }>(`/api/agents/${id}/memory`, { method: "POST", body: json(body) }),
    onSuccess: (data) => queryClient.setQueryData(agentKeys.memory(id), data),
  });
}

export function useAnswerAsk(net: Network) {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: ({
      agentId,
      askId,
      answer,
    }: {
      agentId: string;
      askId: string;
      answer: "approve" | "decline";
    }) =>
      call<{ state: string }>(`/api/agents/${agentId}/asks/${askId}`, {
        method: "POST",
        body: json({ answer }),
      }),
    onSettled: (_data, _error, { agentId }) => {
      void queryClient.invalidateQueries({ queryKey: agentKeys.mine(net) });
      void queryClient.invalidateQueries({ queryKey: agentKeys.one(agentId) });
    },
  });
}

export function createAgent(net: Network, owner: string, draft: AgentDraft) {
  return call<{ id: string }>("/api/agents", { method: "POST", body: json({ net, owner, draft }) });
}

export function deleteAgent(id: string, confirm: string) {
  return call<{ ok: true }>(`/api/agents/${id}`, { method: "DELETE", body: json({ confirm }) });
}

export async function nameFree(net: Network, name: string): Promise<boolean> {
  const answer = await call<{ taken: boolean }>(
    `/api/agents/name?net=${net}&name=${encodeURIComponent(name)}`,
  );
  return !answer.taken;
}

export function startTestRead(net: Network, owner: string, draft: AgentDraft) {
  return call<{ id: string }>("/api/agents/test-read", { method: "POST", body: json({ net, owner, draft }) });
}

/** Reads a test read until it is done or failed. */
export function useTestRead(net: Network, id: string | null) {
  return useQuery({
    queryKey: ["agent-test-read", net, id],
    queryFn: () => call<TestRead>(`/api/agents/test-read/${id}?net=${net}`),
    enabled: id !== null,
    refetchInterval: (query) =>
      query.state.data?.state === "done" || query.state.data?.state === "failed" ? false : 1_500,
  });
}

/** Where an agent's picture is served: its published upload or its drawn face. */
export const pictureUrl = (agent: Pick<AgentView, "id">) => `/api/agents/${agent.id}/picture`;
