import type { NextConfig } from "next";
import os from "node:os";

/** LAN IPs so phones can load Next.js dev JS/HMR (blocked by default in Next 16). */
function lanDevOrigins(): string[] {
  const origins = new Set<string>(["192.168.1.130"]);
  for (const addrs of Object.values(os.networkInterfaces())) {
    for (const addr of addrs ?? []) {
      if (addr.family !== "IPv4" || addr.internal) continue;
      origins.add(addr.address);
    }
  }
  return [...origins];
}

const nextConfig: NextConfig = {
  // Phone / LAN access: http://192.168.x.x:3010 — without this, HTML loads but client JS is blocked.
  allowedDevOrigins: lanDevOrigins(),
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  serverExternalPackages: [],
};

export default nextConfig;
