import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Allow GitHub avatar images in Next.js Image component
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "github.com" },
    ],
  },

  // Security headers
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: [
          { key: "X-Content-Type-Options",    value: "nosniff"          },
          { key: "X-Frame-Options",            value: "DENY"             },
          { key: "X-XSS-Protection",           value: "1; mode=block"   },
          { key: "Referrer-Policy",            value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy",         value: "camera=(), microphone=(), geolocation=()" },
        ],
      },
    ];
  },

  // Turbopack config (Next.js 16 default bundler)
  turbopack: {
    // Three.js works with Turbopack out of the box
  },

  // Experimental: optimise heavy package imports for perf
  experimental: {
    optimizePackageImports: [],
  },
};

export default nextConfig;
