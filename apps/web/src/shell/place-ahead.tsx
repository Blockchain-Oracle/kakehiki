import { PLACES_AHEAD } from "@/copy/web";
import { ButtonLink } from "@/kit/button";
import { SystemMessage } from "./system-message";

type Ahead = (typeof PLACES_AHEAD)["agents" | "borrow" | "treasury"];

/** A tab whose place opens in a later stage: what it will do, in one line, and the way to Markets meanwhile. */
export function PlaceAhead({ copy }: { copy: Ahead }) {
  return (
    <SystemMessage
      title={copy.title}
      body={copy.line}
      actions={<ButtonLink href="/">{PLACES_AHEAD.cta}</ButtonLink>}
      mark={false}
    />
  );
}
