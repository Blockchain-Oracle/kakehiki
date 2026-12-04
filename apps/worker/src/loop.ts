/** Runs `work` every `ms` until stopped; a slow run delays the next instead of overlapping it. */
export function every(ms: number, work: () => Promise<unknown>): () => void {
  let stopped = false;
  let timer: NodeJS.Timeout | undefined;
  const run = async () => {
    if (stopped) return;
    try {
      await work();
    } catch (error) {
      console.error("[loop]", error instanceof Error ? error.message : error);
    }
    if (!stopped) timer = setTimeout(run, ms);
  };
  timer = setTimeout(run, ms);
  return () => {
    stopped = true;
    if (timer) clearTimeout(timer);
  };
}
