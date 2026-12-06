import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { TreasuryPage } from "@/treasury/treasury-page";

/** Treasuries and proposals are made at runtime, so these pages render per request (the shell reads the path). */
export const instant = false;

type Params = Promise<{ account: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: `${(await params).account} · ${TREASURY_COPY.title} · Kakehiki` };
}

/** The account is read inside the Suspense, so the shell prerenders and the page streams in per request. */
export default function TreasuryAccountRoute({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.title} count={6} />}>
        <TreasuryLoader params={params} />
      </Suspense>
    </main>
  );
}

async function TreasuryLoader({ params }: { params: Params }) {
  const { account } = await params;
  if (!/^0\.0\.\d+$/.test(account)) notFound();
  return <TreasuryPage account={account} />;
}
