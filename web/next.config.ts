import path from "node:path";
import type { NextConfig } from "next";

// Static export for Cloudflare Pages: no server routes. Pages read ids from ?id= or #token.
const nextConfig: NextConfig = {
  output: "export",
  trailingSlash: true,
  images: { unoptimized: true },
  turbopack: {
    // The repository root, so app/globals.css can import the shared tokens in docs/design/tokens.css.
    root: path.join(__dirname, ".."),
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
