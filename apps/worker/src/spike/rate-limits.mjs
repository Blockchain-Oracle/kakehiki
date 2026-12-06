// S00 spike: rate limits of the public services the worker and the browser call, measured from the
// production worker's own egress IP. Each target steps through request rates for STEP_S seconds each
// and stops at its first 429. Plain Node (fetch only), so it runs inside the worker container:
//   ssh "$COOLIFY_SSH_HOST" "docker exec -i <worker container> node --input-type=module -" < rate-limits.mjs
const STEP_S = 5;
const TIMEOUT_MS = 8000;
const SUPRA_BODY = JSON.stringify({ pair_indexes: [18, 19, 432], chain_type: "evm" });
const RPC_BODY = JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_blockNumber", params: [] });
const json = { "content-type": "application/json" };

const targets = [
  {
    name: "mirror testnet",
    url: "https://testnet.mirrornode.hedera.com/api/v1/blocks?limit=1",
    rates: [5, 10, 25, 50, 75],
  },
  {
    name: "mirror mainnet",
    url: "https://mainnet.mirrornode.hedera.com/api/v1/blocks?limit=1",
    rates: [5, 10, 25],
  },
  {
    name: "supra testnet",
    url: "https://rpc-testnet-dora-2.supra.com/get_proof",
    method: "POST",
    body: SUPRA_BODY,
    rates: [1, 2, 5, 10, 20],
  },
  {
    name: "supra mainnet",
    url: "https://rpc-mainnet-dora-2.supra.com/get_proof",
    method: "POST",
    body: SUPRA_BODY,
    rates: [1, 2, 5, 10, 20],
  },
  {
    name: "hashio testnet",
    url: "https://testnet.hashio.io/api",
    method: "POST",
    body: RPC_BODY,
    rates: [2, 5, 10, 20],
  },
];

const pct = (xs, p) => (xs.length ? xs[Math.min(xs.length - 1, Math.floor((p / 100) * xs.length))] : 0);

async function one(t) {
  const start = performance.now();
  try {
    const r = await fetch(t.url, {
      method: t.method ?? "GET",
      headers: t.body ? json : undefined,
      body: t.body,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    await r.arrayBuffer();
    const limitHeaders = [...r.headers].filter(([k]) => /rate|retry|limit/i.test(k));
    return { status: r.status, ms: performance.now() - start, limitHeaders };
  } catch (e) {
    return {
      status: e.name === "TimeoutError" ? "timeout" : "error",
      ms: performance.now() - start,
      limitHeaders: [],
    };
  }
}

for (const t of targets) {
  for (const rate of t.rates) {
    const n = rate * STEP_S;
    const jobs = [];
    for (let i = 0; i < n; i++) {
      jobs.push(new Promise((res) => setTimeout(() => one(t).then(res), (i * 1000) / rate)));
    }
    const results = await Promise.all(jobs);
    const counts = {};
    for (const r of results) counts[r.status] = (counts[r.status] ?? 0) + 1;
    const ms = results.map((r) => r.ms).sort((a, b) => a - b);
    const headers = results.find((r) => r.limitHeaders.length)?.limitHeaders ?? [];
    console.log(
      `${t.name.padEnd(15)} ${String(rate).padStart(3)} rps x ${STEP_S}s: ${JSON.stringify(counts)} ` +
        `p50 ${pct(ms, 50).toFixed(0)}ms p95 ${pct(ms, 95).toFixed(0)}ms` +
        (headers.length ? ` headers ${JSON.stringify(headers)}` : ""),
    );
    if (counts[429] || counts.timeout > n / 4) break;
    await new Promise((r) => setTimeout(r, 3000));
  }
}
