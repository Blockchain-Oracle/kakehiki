"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { OrderRow } from "@/agents/job-tabs";
import { ORDERS_COPY } from "@/copy/jobs";
import { PORTFOLIO } from "@/copy/web";
import { EmptyNote, RetryNote, RowsSkeleton } from "@/kit/states";
import { useHydrated } from "@/kit/use-hydrated";
import type { OwnerOrders } from "@/server/jobs";
import { useDeviceSettings } from "@/settings/store";
import { type ActiveAccount, useConnections } from "@/wallet/active-account";
import { ConnectBanner } from "./connect-banner";

/**
 * Portfolio → Orders (flows/defi-jobs.md §2): every order on the order vault for this wallet, whichever of its agents
 * placed it, open first, with Cancel; the same rows as each agent's Orders tab.
 */
export function OrdersList() {
  const hydrated = useHydrated();
  const { active, restoring } = useConnections();
  if (!hydrated) return <RowsSkeleton count={4} label={ORDERS_COPY.home.portfolio} />;
  if (!active)
    return restoring ? (
      <p className="text-body-2 text-neutral2">{PORTFOLIO.reconnecting}</p>
    ) : (
      <ConnectBanner />
    );
  return <Orders account={active} />;
}

function Orders({ account }: { account: ActiveAccount }) {
  const { network: net } = useDeviceSettings();
  const queryClient = useQueryClient();
  const owner = account.evmAddress;
  const key = ["portfolio", net, "orders", owner] as const;
  const query = useQuery({
    queryKey: key,
    queryFn: async () => {
      const response = await fetch(`/api/portfolio/orders?net=${net}&owner=${owner}`, { cache: "no-store" });
      if (!response.ok) throw new Error(`orders ${response.status}`);
      return (await response.json()) as OwnerOrders;
    },
    enabled: owner !== null,
    refetchInterval: 15_000,
  });
  if (!owner || query.isPending) return <RowsSkeleton count={4} label={ORDERS_COPY.home.portfolio} />;
  if (query.isError)
    return <RetryNote text={ORDERS_COPY.home.portfolio} onRetry={() => void query.refetch()} />;
  const { orders, placers, prices } = query.data;
  if (orders.length === 0) return <EmptyNote title={ORDERS_COPY.home.portfolioEmpty} />;
  const held = prices !== null && prices.gapBps > prices.maxGapBps;
  const placerOf = (address: string) =>
    placers.find((p) => (p.evmAddress ?? "").toLowerCase() === address.toLowerCase()) ?? null;
  const refresh = () => void queryClient.invalidateQueries({ queryKey: key });
  const open = orders.filter((o) => o.status === "open");
  const closed = orders.filter((o) => o.status !== "open");
  const list = (rows: typeof orders, isOpen: boolean) => (
    <ol className="flex flex-col">
      {rows.map((o) => (
        <OrderRow
          key={o.id}
          net={net}
          ownerId={account.accountId ?? ""}
          order={o}
          oraclePrice={prices?.oraclePrice ?? null}
          held={isOpen && held}
          placer={placerOf(o.placedBy)}
          canCancel={isOpen && account.accountId !== null}
          onChanged={refresh}
        />
      ))}
    </ol>
  );
  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-2">
        <h2 className="text-subheading-2">{ORDERS_COPY.home.open}</h2>
        {open.length === 0 ? <EmptyNote title={ORDERS_COPY.home.portfolioEmpty} /> : list(open, true)}
      </section>
      {closed.length > 0 ? (
        <section className="flex flex-col gap-2">
          <h2 className="text-subheading-2">{ORDERS_COPY.home.closed}</h2>
          {list(closed, false)}
        </section>
      ) : null}
    </div>
  );
}
