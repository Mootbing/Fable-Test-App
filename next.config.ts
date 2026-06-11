import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Chromium PDF rendering must run from node_modules at runtime —
  // never bundled by Next's server compiler.
  serverExternalPackages: ["@sparticuz/chromium", "puppeteer-core"],
};

export default nextConfig;
