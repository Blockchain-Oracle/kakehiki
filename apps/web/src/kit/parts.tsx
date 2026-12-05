import { Fragment } from "react";

/**
 * A line of short parts joined by " · " that wraps between parts, never through one, so nothing is cut ("Filled by
 * the House", "live entries closed") and no time splits from its round. Empty parts are left out.
 */
export function Parts({ parts }: { parts: readonly (string | null | false | undefined)[] }) {
  const shown = parts.filter((part): part is string => typeof part === "string" && part.length > 0);
  return (
    <>
      {shown.map((part, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: parts are a fixed sentence; the same word can come twice
        <Fragment key={i}>
          {/* The separator leads the next part (a no-break space after it), so a wrap never leaves it dangling. */}
          {i > 0 ? " ·\u00a0" : null}
          <span className="whitespace-nowrap">{part}</span>
        </Fragment>
      ))}
    </>
  );
}

/** Splits a line the copy already joined with " · " back into its parts. */
export const partsOf = (line: string): string[] => line.split(" · ");
