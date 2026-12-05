import { Wrench } from "lucide-react";
import { NETWORK } from "@/copy/web";

/** The top of the account panel on Testnet: 44 px, green, a dashed edge below. CSS shows it, from the network on <html>. */
export function TestnetBanner() {
  return (
    <div className="hidden h-11 items-center gap-2 border-success border-b border-dashed bg-success-secondary px-5 text-body-3 text-success testnet:flex max-md:-mx-4 max-md:mb-2 max-md:px-4 [&_svg]:size-4">
      <Wrench />
      {NETWORK.banner}
    </div>
  );
}
