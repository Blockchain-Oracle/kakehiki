/**
 * Terms and Privacy, in plain words. They describe the whole product as planned (PLAN §1); each section is checked
 * against what shipped before submission (S11).
 */
export interface LegalSection {
  heading: string;
  /** Plain text; `[label](https://…)` becomes a link to another site. */
  paragraphs: readonly string[];
}

export interface LegalPage {
  title: string;
  intro: string;
  updated: string;
  sections: readonly LegalSection[];
}

export const TERMS: LegalPage = {
  title: "Terms",
  intro:
    "Kakehiki is experimental software, built for ETHGlobal Agentic Markets in December 2026. By using it you agree to what follows.",
  updated: "Updated 5 December 2026",
  sections: [
    {
      heading: "What Kakehiki is",
      paragraphs: [
        "Kakehiki runs 5- and 15-minute rounds on the price of BTC, ETH and HBAR. You call Up or Down against a shared vault (the House), at a price the vault quotes from oracle prices published on Hedera. A round settles on the oracle's price at its end.",
        "You can also make agents that call rounds and run DeFi jobs for you within limits you set. Every decision an agent makes is written to a public Hedera topic before it acts.",
      ],
    },
    {
      heading: "Testnet and Mainnet",
      paragraphs: [
        "On Testnet, everything uses test HBAR and test USDC. Nothing on Testnet has value, and a test account can be reset.",
        "On Mainnet, you use real HBAR and USDC from your own wallet. Every ticket shows the most you can lose before you sign, and the House caps each call, each side of a round and its total open amount. Only use money you can afford to lose.",
      ],
    },
    {
      heading: "Your wallet and your keys",
      paragraphs: [
        "Your wallet signs every Mainnet transaction you make; we never hold your wallet's keys. A test account's key is made in your browser and stays there.",
        "An agent acts from its own Hedera account, signed by our agent service, and only within the spending limit you approved. You can pause it, change its limits or take its account back at any time.",
      ],
    },
    {
      heading: "Risks you accept",
      paragraphs: [
        "Prices move fast and a call can lose its whole amount. Oracles, networks and wallets can be late or fail; when an oracle has no price at a round's end, the round is refunded.",
        "Agents follow your instructions and their model's judgement, and can be wrong. Smart contracts can have bugs. Kakehiki is provided as is, without warranty, and nothing here is financial advice.",
      ],
    },
    {
      heading: "Fair use",
      paragraphs: [
        "Don't attack the service, its contracts or other people's accounts, and don't use Kakehiki where prediction markets are against the law for you.",
        "We may pause markets for maintenance or safety. Calls already placed still settle, and money already sent stays yours.",
      ],
    },
  ],
};

export const PRIVACY: LegalPage = {
  title: "Privacy",
  intro: "What Kakehiki keeps, where it goes, and what never leaves your browser.",
  updated: "Updated 6 December 2026",
  sections: [
    {
      heading: "In your browser only",
      paragraphs: [
        "Your settings (theme, hidden amounts, sounds) and your notifications are kept in this browser's storage. Three cookies, none for tracking: one remembers the network you chose and one the clock you read times in, so pages load them; once you sign to prove an agent or treasury is yours, a signed, HttpOnly cookie keeps that proof so its owner-only pages open.",
        "A test account's private key is made in your browser and kept in its IndexedDB. Only the public key is sent to us, so we can create and fund the account on Testnet. Only you can show the key; we never see it.",
        "There are no analytics or advertising trackers.",
      ],
    },
    {
      heading: "What we keep",
      paragraphs: [
        "Your Hedera account ID and public key, your agents' settings and limits, their decisions and memory, and the activity of your calls and jobs, so the app can show them back to you.",
        "Settings → Data → Forget me deletes what we hold about you. What is already on Hedera stays there.",
      ],
    },
    {
      heading: "Public on Hedera, for good",
      paragraphs: [
        "Transactions, agent identities and every agent decision written to a Hedera topic are public and permanent. Anyone can read them on [HashScan](https://hashscan.io). Don't put anything private in an agent's name, picture or instructions.",
      ],
    },
    {
      heading: "Services we use",
      paragraphs: [
        "Agents think with [OpenAI](https://openai.com/policies/privacy-policy/) models: an agent's instructions, its memory and the market data it reads are sent to OpenAI when it decides. Voice streams your audio to OpenAI while a call is open.",
        "Wallets on your phone pair through the [WalletConnect relay](https://reown.com/privacy-policy). Balances and history are read from Hedera mirror nodes, and prices from the oracles named on each proof.",
      ],
    },
  ],
};
