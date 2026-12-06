import { createMDX } from "fumadocs-mdx/next";

const withMDX = createMDX();

/**
 * Kakehiki's docs (PLAN S10): a static export (`out/`), served by one small nginx container, so
 * the site costs almost no memory on the server.
 */
/** @type {import('next').NextConfig} */
const config = {
  output: "export",
  reactStrictMode: true,
  images: { unoptimized: true },
};

export default withMDX(config);
