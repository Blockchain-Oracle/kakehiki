import type { Metadata } from "next";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { TreasuryList } from "@/treasury/treasury-list";

export const metadata: Metadata = {
  title: `${TREASURY_COPY.title} · Kakehiki`,
  description: TREASURY_COPY.sub,
};

/** Treasury: shared accounts whose key is a threshold of their owners', and the proposals that move them. */
export default function TreasuryRoute() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.title} count={3} />}>
        <TreasuryList />
      </Suspense>
    </main>
  );
}
