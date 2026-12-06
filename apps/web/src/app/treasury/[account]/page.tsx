import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { TreasuryPage } from "@/treasury/treasury-page";

type Params = Promise<{ account: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  return { title: `${(await params).account} · ${TREASURY_COPY.title} · Kakehiki` };
}

export default async function TreasuryAccountRoute({ params }: { params: Params }) {
  const { account } = await params;
  if (!/^0\.0\.\d+$/.test(account)) notFound();
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.title} count={6} />}>
        <TreasuryPage account={account} />
      </Suspense>
    </main>
  );
}
