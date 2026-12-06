import { Check as CheckIcon, ExternalLink, X } from "lucide-react";
import type { ReactNode } from "react";

/*
 * One agent decision as the app's decision page shows it (apps/web/src/agents/decision-*): what it did and why,
 * the limits it checked, what it cost to think, then its proof on Hedera (the record on its own topic, the
 * execution record, the hash, the transaction). Values are real, copied from the production database and the
 * topic; the page quotes them verbatim.
 */

type Check = { name: string; value: string; limit: string; pass: boolean };
type Link = { label: string; href: string };

export function Decision({
  agent,
  kind,
  title,
  why,
  checks = [],
  feeds = [],
  thinking,
  topic,
  seq,
  execution,
  hash,
  links = [],
  when,
}: {
  agent: string;
  kind: string;
  title: string;
  why: string;
  checks?: Check[];
  feeds?: string[];
  /** e.g. "decide · gpt-6.2-sol (high) · 859 tokens · 4.9 s · $0.0044" */
  thinking?: string;
  topic: string;
  seq: number;
  execution?: number;
  hash: string;
  links?: Link[];
  when?: string;
}) {
  const topicUrl = `https://hashscan.io/testnet/topic/${topic}`;
  return (
    <div className="not-prose my-8 overflow-hidden rounded-[20px] border border-fd-border bg-fd-background">
      <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-fd-border px-5 py-4">
        <div className="flex flex-col">
          <span className="text-[17px] text-fd-foreground">{title}</span>
          <span className="text-[13px] text-fd-muted-foreground">
            {agent} · {kind}
            {when ? ` · ${when}` : ""}
          </span>
        </div>
        <a
          href={`${topicUrl}/message/${seq}`}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1 text-[13px] text-fd-primary hover:underline"
        >
          Record #{seq} on Hedera <ExternalLink className="size-3" />
        </a>
      </div>

      <div className="flex flex-col gap-5 px-5 py-5">
        <Row label="Why">
          <p className="text-[15px] leading-relaxed text-fd-foreground">{why}</p>
        </Row>

        {checks.length ? (
          <Row label="Limits checked before it acted">
            <ul className="flex flex-col divide-y divide-fd-border rounded-xl border border-fd-border">
              {checks.map((c) => (
                <li
                  key={c.name}
                  className="grid grid-cols-[auto_minmax(0,1fr)_auto] items-center gap-3 px-3 py-2 text-[13.5px]"
                >
                  {c.pass ? (
                    <CheckIcon aria-label="passed" className="size-4 text-[var(--success)]" />
                  ) : (
                    <X aria-label="failed" className="size-4 text-[var(--critical)]" />
                  )}
                  <span className="text-fd-foreground">{c.name}</span>
                  <span className="font-mono text-[12px] text-fd-muted-foreground tabular-nums">
                    {c.value} <span className="opacity-60">/ {c.limit}</span>
                  </span>
                </li>
              ))}
            </ul>
          </Row>
        ) : null}

        {feeds.length ? (
          <Row label="Prices it read">
            <div className="flex flex-wrap gap-2">
              {feeds.map((f) => (
                <span
                  key={f}
                  className="rounded-full border border-fd-border px-2.5 py-1 font-mono text-[12px] text-fd-muted-foreground"
                >
                  {f}
                </span>
              ))}
            </div>
          </Row>
        ) : null}

        {thinking ? (
          <Row label="Thinking cost">
            <span className="font-mono text-[12.5px] text-fd-muted-foreground">{thinking}</span>
          </Row>
        ) : null}

        <Row label="Proof on Hedera">
          <dl className="grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5 text-[13.5px]">
            <dt className="text-fd-muted-foreground">Decision record</dt>
            <dd className="min-w-0 truncate font-mono text-[12.5px]">
              <a
                href={`${topicUrl}/message/${seq}`}
                target="_blank"
                rel="noreferrer"
                className="text-fd-primary"
              >
                {topic} #{seq}
              </a>
            </dd>
            {execution ? (
              <>
                <dt className="text-fd-muted-foreground">Execution record</dt>
                <dd className="min-w-0 truncate font-mono text-[12.5px]">
                  <a
                    href={`${topicUrl}/message/${execution}`}
                    target="_blank"
                    rel="noreferrer"
                    className="text-fd-primary"
                  >
                    {topic} #{execution}
                  </a>
                </dd>
              </>
            ) : null}
            <dt className="text-fd-muted-foreground">Record hash</dt>
            <dd className="min-w-0 truncate font-mono text-[12.5px] text-fd-foreground">{hash}</dd>
          </dl>
          {links.length ? (
            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1">
              {links.map((l) => (
                <a
                  key={l.href}
                  href={l.href}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-[13px] text-fd-primary hover:underline"
                >
                  {l.label} <ExternalLink className="size-3" />
                </a>
              ))}
            </div>
          ) : null}
        </Row>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-2">
      <span className="text-[13px] text-fd-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
