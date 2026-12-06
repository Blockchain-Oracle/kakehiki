/**
 * One check's figures: what it measured, then its rule in grey. A rule that compares ("< 1.60", "≥ 0.6 HBAR") or names
 * a state ("active", "yes") reads "needs …"; a plain amount ("$0.25") is a ceiling and reads "limit …". Records on
 * Hedera are fixed, so the wording is chosen here, from the rule's own form, never by rewriting the record.
 */
export function CheckFigures({
  value,
  limit,
  pass = true,
}: {
  value: string;
  limit: string;
  pass?: boolean;
}) {
  // A record that kept only each check's name and result (to fit one HCS message) has no figures to show.
  if (!value && !limit) return null;
  const word = /^[<>≤≥=]/.test(limit) || !/\d/.test(limit) ? "needs" : "limit";
  return (
    <span className="tabular-nums">
      <span className={pass ? "text-neutral1" : "text-critical"}>{value}</span>
      <span className="text-neutral2">
        {" "}
        · {word} {limit}
      </span>
    </span>
  );
}
