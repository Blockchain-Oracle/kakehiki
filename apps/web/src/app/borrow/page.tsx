import type { Metadata } from "next";
import { Suspense } from "react";
import { BorrowPlace } from "@/borrow/borrow-page";
import { BORROW_COPY } from "@/copy/borrow";
import { RowsSkeleton } from "@/kit/states";

export const metadata: Metadata = {
  title: `${BORROW_COPY.title} · Kakehiki`,
  description: BORROW_COPY.description,
};

/** Borrow: USDC against HBAR on Morpho, the position's health, and its Liquidation guardian; `?owner=0x…` reads anyone's. */
export default function BorrowPage() {
  return (
    <main className="mx-auto w-full max-w-[1200px] px-4 pt-6 pb-24 sm:px-6 lg:pt-8">
      <Suspense fallback={<RowsSkeleton label={BORROW_COPY.title} count={4} />}>
        <BorrowPlace />
      </Suspense>
    </main>
  );
}
