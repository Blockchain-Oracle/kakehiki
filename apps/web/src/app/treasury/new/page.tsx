import type { Metadata } from "next";
import { Suspense } from "react";
import { TREASURY_COPY } from "@/copy/treasury";
import { RowsSkeleton } from "@/kit/states";
import { CreateTreasury } from "@/treasury/create-treasury";

export const metadata: Metadata = { title: `${TREASURY_COPY.new.title} · Kakehiki` };

export default function NewTreasuryRoute() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={TREASURY_COPY.new.title} count={4} />}>
        <CreateTreasury />
      </Suspense>
    </main>
  );
}
