import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { ProposalPage } from "@/treasury/proposal-page";

type Params = Promise<{ account: string; scheduleId: string }>;

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { scheduleId } = await params;
  return { title: `${TREASURY_COPY.proposal.schedule} ${scheduleId} · Kakehiki` };
}

export default async function ProposalRoute({ params }: { params: Params }) {
  const { account, scheduleId } = await params;
  if (!/^0\.0\.\d+$/.test(account) || !/^0\.0\.\d+$/.test(scheduleId)) notFound();
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.proposal.schedule} count={5} />}>
        <ProposalPage account={account} scheduleId={scheduleId} />
      </Suspense>
    </main>
  );
}
