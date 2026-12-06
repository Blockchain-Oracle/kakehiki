import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { ProposalPage } from "@/treasury/proposal-page";

/** Treasuries and proposals are made at runtime, so these pages render per request (the shell reads the path). */
export const instant = false;

type Params = Promise<{ account: string; scheduleId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { scheduleId } = await params;
  return { title: `${TREASURY_COPY.proposal.schedule} ${scheduleId} · Kakehiki` };
}

/** The ids are read inside the Suspense, so the shell prerenders and the page streams in per request. */
export default function ProposalRoute({ params }: { params: Params }) {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.proposal.schedule} count={5} />}>
        <ProposalLoader params={params} />
      </Suspense>
    </main>
  );
}

async function ProposalLoader({ params }: { params: Params }) {
  const { account, scheduleId } = await params;
  if (!/^0\.0\.\d+$/.test(account) || !/^0\.0\.\d+$/.test(scheduleId)) notFound();
  return <ProposalPage account={account} scheduleId={scheduleId} />;
}
