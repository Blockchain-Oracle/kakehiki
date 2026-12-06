import { cn } from "./cn";

/**
 * A money figure with its decimals faded, the way a wallet shows a total: "$3" in full ink, ".58" quieter. Hidden
 * amounts (dots), whole numbers and amounts under one (where the cents are the whole amount) show as they are.
 */
export function Amount({ value, className }: { value: string; className?: string }) {
  const dot = value.lastIndexOf(".");
  const whole = value.slice(0, dot).replace(/[^0-9]/g, "");
  if (dot === -1 || /^0*$/.test(whole)) return <span className={cn("tabular-nums", className)}>{value}</span>;
  return (
    <span className={cn("tabular-nums", className)}>
      {value.slice(0, dot)}
      <span className="text-neutral3">{value.slice(dot)}</span>
    </span>
  );
}
