import type { Metadata } from "next";
import { TERMS } from "@/copy/legal";
import { LegalArticle } from "@/shell/legal-page";

export const metadata: Metadata = { title: `${TERMS.title} · Kakehiki`, description: TERMS.intro };

export default function TermsPage() {
  return <LegalArticle page={TERMS} />;
}
