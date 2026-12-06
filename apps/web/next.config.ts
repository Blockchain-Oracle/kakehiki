import path from "node:path";
import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // A self-contained server for the Docker image; traced from the monorepo root so workspace
  // packages are included (Next.js docs, output: "standalone", monorepo caveat).
  output: "standalone",
  outputFileTracingRoot: path.join(__dirname, "../.."),
  // Workspace packages ship TypeScript source.
  transpilePackages: ["@kakehiki/agents", "@kakehiki/core", "@kakehiki/db", "@kakehiki/hedera"],
  cacheComponents: true,
  partialPrefetching: true,
  reactCompiler: true,
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
