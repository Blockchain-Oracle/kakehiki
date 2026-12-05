import { cn } from "./cn";

/**
 * A money figure with its decimals faded, the way a wallet shows a total: "$3" in full ink, ".58" quieter. Hidden
 * amounts (dots) and whole numbers show as they are.
 */
export function Amount({ value, className }: { value: string; className?: string }) {
  const dot = value.lastIndexOf(".");
  if (dot === -1) return <span className={className}>{value}</span>;
  return (
    <span className={cn("tabular-nums", className)}>
      {value.slice(0, dot)}
      <span className="text-neutral3">{value.slice(dot)}</span>
    </span>
  );
}
