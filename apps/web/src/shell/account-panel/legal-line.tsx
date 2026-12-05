import Link from "next/link";
import { CONNECT } from "@/copy/web";

/** "By … you agree to the Terms and Privacy": `{terms}` and `{privacy}` in `template` become the two links. */
export function LegalLine({ template }: { template: string }) {
  const [before, rest = ""] = template.split("{terms}");
  const [middle, after = ""] = rest.split("{privacy}");
  return (
    <>
      {before}
      <Link href="/terms" className="text-neutral1 underline-offset-2 hover:underline">
        {CONNECT.terms}
      </Link>
      {middle}
      <Link href="/privacy" className="text-neutral1 underline-offset-2 hover:underline">
        {CONNECT.privacy}
      </Link>
      {after}
    </>
  );
}
