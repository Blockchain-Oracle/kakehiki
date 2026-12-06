"use client";

import { NETWORK_CONFIG } from "@kakehiki/core";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { pictureUrl } from "@/agents/api";
import { decisionTitle, plainWhy } from "@/agents/format";
import { useClock } from "@/clock/use-clock";
import { KIND } from "@/copy/agents";
import { LANDING } from "@/copy/landing";
import { ButtonLink } from "@/kit/button";
import { HashscanLink } from "@/kit/hashscan-link";
import { useNow } from "@/live/clock";
import type { LiveAgent } from "@/server/agents";

/**
 * "Agents calling now": each live agent's face, name and kind, its newest decision in words, how long ago, and that
 * decision's record on Hedera. A row opens the decision; the record opens HashScan.
 */
export function AgentsNow({ rows, nowMs }: { rows: LiveAgent[]; nowMs: number }) {
  const clock = useClock();
  const now = useNow(nowMs);
  return (
    <section aria-labelledby="now-title" className="flex flex-col gap-5">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="flex flex-col gap-1">
          <h2 id="now-title" className="text-heading-3 text-neutral1">
            {LANDING.now.title}
          </h2>
          <p className="text-body-2 text-neutral2">{LANDING.now.sub}</p>
        </div>
        <Link
          href="/agents"
          className="flex items-center gap-1 text-button-3 text-accent1-ink hover:underline"
        >
          {LANDING.now.all}
          <ArrowRight aria-hidden className="size-4" />
        </Link>
      </div>
      {rows.length === 0 ? (
        <div className="flex flex-col items-start gap-3 rounded-20 border border-surface3 p-6">
          <p className="text-body-2 text-neutral2">{LANDING.now.none}</p>
          <ButtonLink href="/agents/new" variant="branded" size="small">
            {LANDING.now.make}
          </ButtonLink>
        </div>
      ) : (
        <ul className="grid gap-3 md:grid-cols-2 lg:grid-cols-3">
          {rows.map(({ agent, last }) => {
            const record =
              last && agent.decisionTopicId && last.decisionSeq !== null
                ? `${NETWORK_CONFIG[agent.net].hashscanUrl}/topic/${agent.decisionTopicId}/message/${last.decisionSeq}`
                : null;
            const href = last ? `/agents/${agent.id}/decisions/${last.n}` : `/agents/${agent.id}`;
            return (
              <li
                key={agent.id}
                // Phones show the three newest; See every agent has the rest.
                className="relative flex flex-col gap-3 rounded-20 border border-surface3 p-4 transition-colors hover:bg-surface2 max-md:[&:nth-child(n+4)]:hidden"
              >
                <div className="flex items-center gap-3">
                  {/* biome-ignore lint/performance/noImgElement: its picture, served from its own route */}
                  <img src={pictureUrl(agent)} alt="" className="size-10 rounded-full bg-surface2" />
                  <div className="flex min-w-0 flex-col">
                    <Link
                      href={href}
                      className="truncate text-subheading-2 text-neutral1 after:absolute after:inset-0 after:rounded-20"
                    >
                      {agent.name}
                    </Link>
                    <span className="truncate text-body-4 text-neutral2">{KIND[agent.kind].name}</span>
                  </div>
                </div>
                {last ? (
                  <>
                    <p className="text-body-2 text-neutral1">
                      {decisionTitle(last)}
                      <span className="text-neutral2"> · {clock.ago(last.atMs, now)}</span>
                    </p>
                    <p className="line-clamp-2 text-body-3 text-neutral2">{plainWhy(last.why)}</p>
                    {record ? (
                      // Above the row's own link, so it opens HashScan rather than the decision.
                      <span className="relative z-10 self-start">
                        <HashscanLink href={record} className="text-body-4">
                          {LANDING.now.record(last.decisionSeq ?? last.n)}
                        </HashscanLink>
                      </span>
                    ) : null}
                  </>
                ) : (
                  <p className="text-body-3 text-neutral2">{LANDING.now.first}</p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
