"use client";

import { SYSTEM } from "@/copy/web";
import { Button, ButtonLink } from "@/kit/button";
import { HEAD_SCRIPT } from "@/settings/device";
import { SystemMessage } from "@/shell/system-message";
import "./globals.css";

/**
 * When the root layout itself fails: its own document (no shell around it), the same words as any other error, and
 * the head script so the theme still matches.
 */
export default function GlobalError({ error, retry }: { error: unknown; retry: () => void }) {
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;
  return (
    <html lang="en" suppressHydrationWarning>
      <head>
        <title>{SYSTEM.errorTitle}</title>
        {/* biome-ignore lint/security/noDangerouslySetInnerHtml: a fixed string from our own code, no input */}
        <script dangerouslySetInnerHTML={{ __html: HEAD_SCRIPT }} />
      </head>
      <body>
        <SystemMessage
          title={SYSTEM.errorTitle}
          body={SYSTEM.errorBody}
          actions={
            <>
              <Button onClick={() => retry()}>{SYSTEM.retry}</Button>
              <ButtonLink href="/status" emphasis="text">
                {SYSTEM.checkStatus}
              </ButtonLink>
            </>
          }
          footnote={digest ? SYSTEM.digest(digest) : null}
        />
      </body>
    </html>
  );
}
