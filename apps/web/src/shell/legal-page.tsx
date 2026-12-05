import type { LegalPage } from "@/copy/legal";

/** Terms and Privacy: one readable column, a heading per section. */
export function LegalArticle({ page }: { page: LegalPage }) {
  return (
    <main className="mx-auto max-w-[680px] px-4 pt-10 pb-24">
      <h1 className="text-heading-2">{page.title}</h1>
      <p className="pt-3 text-body-1 text-neutral2">{page.intro}</p>
      <p className="pt-2 text-body-3 text-neutral3">{page.updated}</p>
      {page.sections.map((section) => (
        <section key={section.heading} className="pt-10">
          <h2 className="text-heading-3">{section.heading}</h2>
          {section.paragraphs.map((paragraph) => (
            <p key={paragraph} className="pt-3 text-body-2 text-neutral1">
              {paragraph}
            </p>
          ))}
        </section>
      ))}
    </main>
  );
}
