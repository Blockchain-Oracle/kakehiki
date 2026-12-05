import { Wrench } from "lucide-react";
import { NETWORK } from "@/copy/web";

/** The top of the account panel on Testnet: 44 px and green. CSS shows it, from the network on <html>. */
export function TestnetBanner() {
  return (
    <div className="hidden h-11 items-center gap-2 border-surface3 border-b bg-success-secondary px-5 text-body-3 text-neutral1 testnet:flex max-md:-mx-4 max-md:mb-2 max-md:px-4 [&_svg]:size-4 [&_svg]:text-success">
      <Wrench />
      {NETWORK.banner}
    </div>
  );
}
