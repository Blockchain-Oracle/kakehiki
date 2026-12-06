import type { Metadata } from "next";
import { PRIVACY } from "@/copy/legal";
import { LegalArticle } from "@/shell/legal-page";

export const metadata: Metadata = { title: `${PRIVACY.title} · Kakehiki`, description: PRIVACY.intro };

export default function PrivacyPage() {
  return <LegalArticle page={PRIVACY} />;
}
