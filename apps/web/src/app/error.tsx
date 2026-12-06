"use client";

import { useEffect } from "react";
import { SYSTEM } from "@/copy/web";
import { Button, ButtonLink } from "@/kit/button";
import { SystemMessage } from "@/shell/system-message";

/** A page that threw: nothing was sent, Retry fetches and renders it again, and Status says whether a part is down. */
export default function ErrorPage({ error, retry }: { error: unknown; retry: () => void }) {
  useEffect(() => {
    console.error(error);
  }, [error]);
  const digest = error instanceof Error && "digest" in error ? String(error.digest) : null;

  return (
    <SystemMessage
      title={SYSTEM.errorTitle}
      body={SYSTEM.errorBody}
      actions={
        <>
          <Button onClick={() => retry()}>{SYSTEM.retry}</Button>
          <ButtonLink href="/" emphasis="secondary">
            {SYSTEM.backToMarkets}
          </ButtonLink>
          <ButtonLink href="/status" emphasis="text">
            {SYSTEM.checkStatus}
          </ButtonLink>
        </>
      }
      footnote={digest ? SYSTEM.digest(digest) : null}
    />
  );
}
