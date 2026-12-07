import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  ...(process.env.NEXT_OUTPUT_STANDALONE === "true" ? { output: "standalone" } : {}),
  images: {
    unoptimized: true,
  },
  poweredByHeader: false,
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          // The portal is legitimately embedded (Arena preview / partner
          // panels). X-Frame-Options would block that outright, so framing is
          // governed by CSP frame-ancestors instead: self + preview hosts.
          {
            key: "Content-Security-Policy",
            value:
              "frame-ancestors 'self' https://*.e2b.app https://e2b.app https://*.arena.ai https://arena.ai http://localhost:* http://127.0.0.1:*",
          },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          {
            key: "Permissions-Policy",
            value: "camera=(), microphone=(), geolocation=()",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
