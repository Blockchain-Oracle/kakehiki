import { Logo } from "@/components/brand/Logo";

export default function Home() {
  return (
    <main className="mx-auto flex max-w-[1200px] flex-col gap-6 px-4 py-10">
      <Logo />
      <h1 className="text-heading-1">Call the next five minutes</h1>
      <p className="text-body-2 text-neutral2">BTC, ETH and HBAR rounds against an oracle-priced house.</p>
    </main>
  );
}
