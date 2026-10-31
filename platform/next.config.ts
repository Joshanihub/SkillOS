import type { NextConfig } from "next";
import path from "node:path";

const nextConfig: NextConfig = {
  // Allow GitHub avatar images in Next.js Image component
  images: {
    remotePatterns: [
      { protocol: "https", hostname: "avatars.githubusercontent.com" },
      { protocol: "https", hostname: "github.com" },
      { protocol: "https", hostname: "mcprush.com" },
    ],
  },

  // Security headers
  async headers() {
    return [
      {
        // Global security headers applied to every route
        source: "/(.*)",
        headers: [
          {
            key: "Content-Security-Policy",
            value: [
              "default-src 'self'",
              "script-src 'self' 'unsafe-inline' https://js.stripe.com",
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: blob: https://avatars.githubusercontent.com https://github.com https://mcprush.com https://*.stripe.com",
              "connect-src 'self' https://api.stripe.com https: wss:",
              "frame-src 'self' https://js.stripe.com https://hooks.stripe.com",
              "frame-ancestors 'none'",
              "base-uri 'self'",
              "form-action 'self'",
            ].join("; "),
          },
          { key: "X-Content-Type-Options", value: "nosniff" },
          { key: "X-Frame-Options", value: "DENY" },
          { key: "X-XSS-Protection", value: "1; mode=block" },
          { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
          { key: "Permissions-Policy", value: "geolocation=()" },
        ],
      },
      {
        // REPAIR 13: Skill Studio requires camera and microphone for transcription.
        // Override the global Permissions-Policy for /studio/* routes only.
        source: "/studio(.*)",
        headers: [
          { key: "Permissions-Policy", value: "geolocation=(), camera=*, microphone=*" },
        ],
      },
    ];
  },

  // Turbopack config (Next.js 16 default bundler)
  turbopack: {
    // Three.js works with Turbopack out of the box
  },

  // Experimental: optimise heavy package imports for serverless function performance and bundle size
  experimental: {
    optimizePackageImports: [
      "@phosphor-icons/react",
      "three",
      "gsap",
      "recharts",
      "yaml",
      "zod",
    ],
  },

  outputFileTracingRoot: path.join(__dirname, ".."),

  // Include only the sibling registry for serverless function traces
  outputFileTracingIncludes: {
    "/*": ["../registry/**/*"],
  },

  // Prune heavy non-runtime folders from serverless function bundles to minimize Vercel storage
  outputFileTracingExcludes: {
    "/*": [
      "../infra/**/*",
      "../cli/**/*",
      "../dcs/**/*",
      "../tests/**/*",
      "../scratch/**/*",
      "../private/**/*",
      "../.git/**/*",
      "../.agents/**/*",
      "../.kiro/**/*",
      "../runtime/src/tests/**/*",
      "../platform/src/**/__tests__/**/*",
      "../platform/src/**/*.test.ts",
      "../platform/src/**/*.test.tsx",
      "../platform/tests/**/*",
    ],
  },
};

export default nextConfig;
