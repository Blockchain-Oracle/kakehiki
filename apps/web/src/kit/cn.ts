/** Joins class names, skipping the falsy ones. Components append a caller's class last. */
export function cn(...parts: (string | false | null | undefined)[]): string {
  return parts.filter(Boolean).join(" ");
}
