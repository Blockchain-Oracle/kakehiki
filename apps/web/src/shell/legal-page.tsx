import type { ReactNode } from "react";
import type { LegalPage } from "@/copy/legal";

const LINK = /\[([^\]]+)\]\((https:\/\/[^)\s]+)\)/g;

/** A paragraph's text with its `[label](https://…)` links, which open the other site in a new tab. */
function withLinks(text: string): ReactNode[] {
  const parts: ReactNode[] = [];
  let last = 0;
  for (const match of text.matchAll(LINK)) {
    const [whole, label, href] = match;
    parts.push(text.slice(last, match.index));
    parts.push(
      <a key={href} href={href} target="_blank" rel="noreferrer" className="text-accent1-ink hover:underline">
        {label}
      </a>,
    );
    last = match.index + whole.length;
  }
  parts.push(text.slice(last));
  return parts;
}

/** Terms and Privacy: one readable column, a heading per section. */
export function LegalArticle({ page }: { page: LegalPage }) {
  return (
    <main className="mx-auto max-w-[680px] px-4 pt-10 pb-24">
      <h1 className="text-heading-2">{page.title}</h1>
      <p className="pt-3 text-body-1 text-neutral2">{page.intro}</p>
      <p className="pt-2 text-body-3 text-neutral2">{page.updated}</p>
      {page.sections.map((section) => (
        <section key={section.heading} className="pt-10">
          <h2 className="text-heading-3">{section.heading}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="pt-3 text-body-2 text-neutral1">
              {withLinks(paragraph)}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
