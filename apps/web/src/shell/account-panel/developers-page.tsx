"use client";

import { NETWORK_NAMES } from "@kakehiki/core";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ExternalLink, KeyRound, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { useClock } from "@/clock/use-clock";
import { SETTINGS } from "@/copy/web";
import { Button } from "@/kit/button";
import { cn } from "@/kit/cn";
import { CopyButton } from "@/kit/copy-button";
import { RowsSkeleton } from "@/kit/states";
import { useDeviceSettings } from "@/settings/store";
import type { ActiveAccount } from "@/wallet/active-account";
import { useOwner } from "@/wallet/owner-session";
import { PageHeader } from "./page-header";
import { Section } from "./settings-parts";

const D = SETTINGS.developers;

interface KeyView {
  id: string;
  name: string;
  prefix: string;
  drafts: number;
  createdAt: string;
  lastUsedAt: string | null;
  revokedAt: string | null;
}

interface ApiIndex {
  openapi: string;
  mcp: string;
  llms: string;
}

/**
 * Settings → Developers (A3): API keys for one account on one network, for an outside agent that drafts trades
 * through the API or the MCP server. A new key shows once, whole, with Copy; afterwards only its first characters.
 * Revoke stops drafts with it from the next call. The addresses to point an agent at sit underneath.
 */
export function DevelopersPage({ account }: { account: ActiveAccount }) {
  const { network } = useDeviceSettings();
  const owner = useOwner(account, network);
  const accountId = account.accountId ?? null;

  return (
    <div>
      <PageHeader title={D.title} back="settings" />
      <p className="pb-4 text-body-3 text-neutral2">{D.intro}</p>
      {owner.checking ? (
        <RowsSkeleton label={D.keys} count={2} />
      ) : !owner.signedIn || !accountId ? (
        <Section>
          <Button fill emphasis="secondary" loading={owner.pending} onClick={() => void owner.signIn()}>
            {D.signIn}
          </Button>
          <p className="pt-1 text-center text-body-4 text-neutral2">{owner.error ?? D.signInHint}</p>
        </Section>
      ) : (
        <Keys accountId={accountId} />
      )}
      <ConnectAgent />
    </div>
  );
}

function Keys({ accountId }: { accountId: string }) {
  const { network } = useDeviceSettings();
  const clock = useClock();
  const queryClient = useQueryClient();
  const queryKey = ["api-keys", network, accountId] as const;
  const [name, setName] = useState("");
  const [fresh, setFresh] = useState<string | null>(null);
  const [asking, setAsking] = useState<string | null>(null);

  const keys = useQuery({
    queryKey,
    queryFn: async (): Promise<KeyView[]> => {
      const response = await fetch(`/api/keys?net=${network}&account=${accountId}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return ((await response.json()) as { keys: KeyView[] }).keys;
    },
  });

  const create = useMutation({
    mutationFn: async (): Promise<string> => {
      const response = await fetch("/api/keys", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ net: network, account: accountId, name: name.trim() }),
      });
      const body = (await response.json().catch(() => ({}))) as {
        key?: string;
        error?: string;
        max?: number;
      };
      if (response.status === 429 && body.max) throw new Error(D.tooMany(body.max));
      if (!response.ok || !body.key) throw new Error(D.failed);
      return body.key;
    },
    onSuccess: async (key) => {
      setFresh(key);
      setName("");
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const revoke = useMutation({
    mutationFn: async (id: string) => {
      const response = await fetch(`/api/keys/${id}?net=${network}&account=${accountId}`, {
        method: "DELETE",
      });
      if (!response.ok) throw new Error(D.revokeFailed);
    },
    onSettled: async () => {
      setAsking(null);
      await queryClient.invalidateQueries({ queryKey });
    },
  });

  const list = keys.data ?? [];
  return (
    <>
      {fresh ? (
        <section className="mb-5 rounded-16 border border-surface3 bg-surface2 p-3">
          <p className="flex items-center gap-1.5 pb-2 text-body-3 text-warning-ink [&_svg]:size-4">
            <TriangleAlert aria-hidden />
            {D.shownOnce}
          </p>
          <div className="flex items-center gap-2 rounded-12 bg-surface1 py-1 pr-1 pl-3">
            <code className="min-w-0 flex-1 break-all font-mono text-body-3 text-neutral1">{fresh}</code>
            <CopyButton value={fresh} label={D.copyKey} copiedLabel={D.copied} look="ghost">
              {D.copy}
            </CopyButton>
          </div>
          <Button className="mt-3" fill size="small" emphasis="secondary" onClick={() => setFresh(null)}>
            {D.done}
          </Button>
        </section>
      ) : null}
      <Section>
        <form
          className="flex flex-col gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            if (name.trim()) create.mutate();
          }}
        >
          <label className="flex flex-col gap-1">
            <span className="text-body-3 text-neutral2">{D.name}</span>
            <input
              autoComplete="off"
              maxLength={60}
              placeholder={D.namePlaceholder}
              value={name}
              onChange={(event) => setName(event.target.value)}
              className="min-h-12 rounded-16 bg-surface2 px-3 text-body-2 text-neutral1 outline-none placeholder:text-neutral3 focus:ring-1 focus:ring-neutral3"
            />
          </label>
          <Button type="submit" fill disabled={!name.trim()} loading={create.isPending}>
            {D.create(NETWORK_NAMES[network])}
          </Button>
          {create.error ? <p className="text-body-4 text-critical">{create.error.message}</p> : null}
        </form>
      </Section>
      <Section title={D.keys}>
        {keys.isPending ? (
          <RowsSkeleton label={D.keys} count={2} />
        ) : list.length === 0 ? (
          <p className="py-2 text-body-3 text-neutral2">{D.empty}</p>
        ) : (
          <ul className="flex flex-col divide-y divide-surface3">
            {list.map((key) => (
              <li key={key.id} className={cn("flex flex-col gap-2 py-3", key.revokedAt && "opacity-60")}>
                <div className="flex items-start gap-3">
                  <KeyRound aria-hidden className="mt-0.5 size-4 shrink-0 text-neutral2" />
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-body-2 text-neutral1">{key.name}</p>
                    <p className="font-mono text-body-4 text-neutral2">{key.prefix}…</p>
                    <p className="text-body-4 text-neutral2">
                      {key.revokedAt
                        ? `${D.revoked} ${clock.ago(Date.parse(key.revokedAt))}`
                        : key.lastUsedAt
                          ? D.used(clock.ago(Date.parse(key.lastUsedAt)), key.drafts)
                          : `${D.created(clock.ago(Date.parse(key.createdAt)))} · ${D.neverUsed}`}
                    </p>
                  </div>
                  {key.revokedAt || asking === key.id ? null : (
                    <Button
                      size="xsmall"
                      variant="critical"
                      emphasis="text"
                      onClick={() => setAsking(key.id)}
                    >
                      {D.revoke}
                    </Button>
                  )}
                </div>
                {asking === key.id ? (
                  <div className="flex items-center justify-between gap-2 rounded-12 bg-critical-secondary py-1.5 pr-1.5 pl-3">
                    <span className="text-body-4 text-critical">{D.revokeAsk}</span>
                    <span className="flex gap-1">
                      <Button size="xsmall" emphasis="text" onClick={() => setAsking(null)}>
                        {D.cancel}
                      </Button>
                      <Button
                        size="xsmall"
                        variant="critical"
                        loading={revoke.isPending}
                        onClick={() => revoke.mutate(key.id)}
                      >
                        {D.revoke}
                      </Button>
                    </span>
                  </div>
                ) : null}
              </li>
            ))}
          </ul>
        )}
        {revoke.error ? <p className="text-body-4 text-critical">{revoke.error.message}</p> : null}
      </Section>
    </>
  );
}

/** Where an outside agent connects: the API's front door, the MCP server, and the guide written for agents. */
function ConnectAgent() {
  const index = useQuery({
    queryKey: ["api-index"],
    queryFn: async (): Promise<ApiIndex> => (await fetch("/api/v1")).json() as Promise<ApiIndex>,
    staleTime: Number.POSITIVE_INFINITY,
  });
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const rows = [
    { label: D.api, url: `${origin}/api/v1` },
    ...(index.data ? [{ label: D.mcp, url: index.data.mcp }] : []),
  ];
  return (
    <Section title={D.connect}>
      {rows.map((row) => (
        <div key={row.label} className="flex min-h-12 items-center justify-between gap-3">
          <div className="min-w-0">
            <p className="text-body-2 text-neutral1">{row.label}</p>
            <p className="truncate font-mono text-body-4 text-neutral2">{row.url}</p>
          </div>
          <CopyButton value={row.url} label={D.copyUrl(row.label)} copiedLabel={D.copied} />
        </div>
      ))}
      <a
        href="/llms.txt"
        target="_blank"
        rel="noreferrer"
        className="-mx-2 flex min-h-12 items-center justify-between gap-3 rounded-12 px-2 text-body-2 text-neutral1 hover:bg-surface2"
      >
        {D.guide}
        <ExternalLink aria-hidden className="size-4 text-neutral2" />
      </a>
    </Section>
  );
}
