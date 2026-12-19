import type { NextConfig } from "next";

// The Cloudinary account is the only remote image host, and its cloud name
// scopes the delivery path. Falls back to the whole host if the variable is
// missing, so a misconfigured environment fails at upload rather than here.
const cloudName = process.env.CLOUDINARY_CLOUD_NAME;

const nextConfig: NextConfig = {
  // Dev only: other hostnames that may load dev assets and hot reload
  // (only localhost is allowed by default). 127.0.0.1 is the Playwright
  // base URL; the LAN IP is for phone testing; then the ngrok tunnel.
  // A page opened from a hostname not listed here never runs its scripts.
  allowedDevOrigins: ["127.0.0.1", "192.168.1.16", "*.ngrok-free.app", "*.ngrok-free.dev"],

  images: {
    remotePatterns: [
      {
        protocol:  "https",
        hostname: "res.cloudinary.com",
        port: "",
        // Public avatar delivery only. `search` is deliberately left open:
        // the profile page appends a ?t= cache-buster after each upload.
        pathname: cloudName ? `/${cloudName}/image/upload/**` : "/**",
      },
    ],
  },

  // Do not advertise the framework to anyone fingerprinting the stack.
  poweredByHeader: false,

  // Since Next 16.3, `next dev` writes its own blocks into AGENTS.md on every
  // start. AGENTS.md is owner-edited only, so both writers stay off.
  // Security updates are still checked with `npm audit`.
  agentRules: false,
  experimental: {
    agentUpgrade: false,
  },

  // Belt-and-braces: proxy.ts sets the full policy per request, but these
  // are applied by next.config first (see the proxy execution order in the
  // Next docs) so they survive even if a matcher change skips the proxy.
  async headers() {
    return [
      {
        source: "/:path*",
        headers: [
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          {
            key: "Referrer-Policy",
            value: "strict-origin-when-cross-origin",
          },
        ],
      },
    ];
  },
};

export default nextConfig;
