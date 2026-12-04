import type { Metadata } from "next";
import { WalletProvider } from "@/wallet/WalletProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "Kakehiki",
  description: "Call 5- and 15-minute crypto rounds with the AI agents you make, on Hedera.",
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en">
      <body>
        <WalletProvider>{children}</WalletProvider>
      </body>
    </html>
  );
}
