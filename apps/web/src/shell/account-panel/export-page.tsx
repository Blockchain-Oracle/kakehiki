"use client";

import { Eye, EyeOff, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { ACCOUNT, EXPORT_KEY } from "@/copy/web";
import { Button } from "@/kit/button";
import { CopyButton } from "@/kit/copy-button";
import { testPrivateKey } from "@/wallet/test-account";
import { PageHeader } from "./page-header";

/**
 * Export key (test account only): how to take the account to HashPack, and the key itself behind "Show key once",
 * read from IndexedDB only when asked and dropped from the page when hidden or left.
 */
export function ExportPage() {
  const [key, setKey] = useState<{ raw: string; der: string } | null>(null);
  const [error, setError] = useState<string | null>(null);
  // Never kept beyond this page.
  useEffect(() => () => setKey(null), []);

  const show = async () => {
    setError(null);
    const found = await testPrivateKey().catch(() => null);
    if (found) setKey(found);
    else setError(EXPORT_KEY.missing);
  };

  return (
    <div>
      <PageHeader title={EXPORT_KEY.title} back="main" />
      <p className="mb-4 flex items-start gap-2 rounded-12 bg-warning-secondary p-3 text-body-3 text-warning-ink [&_svg]:mt-0.5 [&_svg]:size-4 [&_svg]:shrink-0">
        <TriangleAlert />
        {EXPORT_KEY.warning}
      </p>
      <h3 className="pb-2 text-subheading-2 text-neutral1">{EXPORT_KEY.toHashPack}</h3>
      <ol className="mb-4 flex list-decimal flex-col gap-1 pl-5 text-body-3 text-neutral2">
        {EXPORT_KEY.hashPackSteps.map((line) => (
          <li key={line}>{line}</li>
        ))}
      </ol>
      {key ? (
        <div className="flex flex-col gap-3">
          <KeyBox label={EXPORT_KEY.derLabel} value={key.der} />
          <KeyBox label={EXPORT_KEY.rawLabel} value={key.raw} />
          <Button emphasis="secondary" fill onClick={() => setKey(null)}>
            <EyeOff />
            {EXPORT_KEY.hide}
          </Button>
        </div>
      ) : (
        <Button variant="branded" emphasis="secondary" fill onClick={() => void show()}>
          <Eye />
          {EXPORT_KEY.showOnce}
        </Button>
      )}
      {error ? (
        <p role="alert" className="pt-3 text-body-3 text-critical">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function KeyBox({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="pb-1 text-body-4 text-neutral2">{label}</p>
      <div className="flex items-start gap-2 rounded-12 bg-surface2 p-3">
        <p className="min-w-0 flex-1 break-all font-mono text-body-4 text-neutral1">{value}</p>
        <CopyButton value={value} label={EXPORT_KEY.copyKey} copiedLabel={ACCOUNT.copied} />
      </div>
    </div>
  );
}
