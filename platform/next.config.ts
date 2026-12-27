import type { NextConfig } from "next";
import path from "node:path";

const isDev = process.env.NODE_ENV === "development";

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
              `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""} https://js.stripe.com https://*.posthog.com`,
              "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
              "font-src 'self' https://fonts.gstatic.com data:",
              "img-src 'self' data: blob: https://avatars.githubusercontent.com https://github.com https://mcprush.com https://*.stripe.com",
              "connect-src 'self' https://api.stripe.com https://*.posthog.com https: wss:",
              "worker-src 'self' blob: data:",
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

  // FS-26: Scope sibling registry inclusion ONLY to routes that read filesystem skills.
  // Previously /* traced the entire registry into all 40+ API routes, bloating Vercel function storage.
  outputFileTracingIncludes: {
    "/skills": ["../registry/**/*"],
    "/skills/[slug]": ["../registry/**/*"],
    "/api/skills": ["../registry/**/*"],
    "/api/skills/[slug]": ["../registry/**/*"],
    "/studio": ["../registry/**/*"],
    "/studio/**": ["../registry/**/*"],
    "/api/contributions/**": ["../registry/**/*"],
    "/api/answers": ["../docs/niche-sprint/KENYA-CURATED-CORPUS.json"],
    "/api/mcp": ["../docs/niche-sprint/KENYA-CURATED-CORPUS.json"],
  },

  // Prune heavy non-runtime folders, dev infrastructure, tests, source maps,
  // Prisma CLI engines, and documentation from serverless function bundles to minimize Vercel storage.
  outputFileTracingExcludes: {
    "/*": [
      "../infra/**/*",
      "../cli/**/*",
      "../dcs/**/*",
      "../tests/**/*",
      "../scratch/**/*",
      "../private/**/*",
      "../docs/**/*",
      "../rfcs/**/*",
      "../scripts/**/*",
      "../validation/**/*",
      "../workflows/**/*",
      "../sds/**/*",
      "../sdk/**/*",
      "../.git/**/*",
      "../.agents/**/*",
      "../.kiro/**/*",
      "../.vscode/**/*",
      "../runtime/src/tests/**/*",
      "../platform/src/**/__tests__/**/*",
      "../platform/src/**/*.test.ts",
      "../platform/src/**/*.test.tsx",
      "../platform/tests/**/*",
      "../platform/scripts/**/*",
      "../platform/.npm-cache/**/*",
      "../platform/.cas-storage/**/*",
      "**/node_modules/**/*.map",
      "**/node_modules/**/*.md",
      "**/node_modules/**/tests/**/*",
      "**/node_modules/**/__tests__/**/*",
      "**/node_modules/@prisma/engines/**/*",
      "**/node_modules/prisma/**/*",
      "**/node_modules/.prisma/client/*windows*",
      "**/node_modules/.prisma/client/*.dll.node*",
      "**/node_modules/.prisma/client/*.tmp*",
      "**/node_modules/.prisma/client/*darwin*",
      "**/node_modules/@prisma/client/runtime/*.wasm",
      "**/node_modules/@prisma/client/runtime/query_engine_bg.mysql.wasm",
      "**/node_modules/@prisma/client/runtime/query_engine_bg.sqlite.wasm",
      "**/node_modules/@prisma/client/runtime/query_engine_bg.postgresql.wasm",
      "**/node_modules/@prisma/client/runtime/react-native.js",
      "**/node_modules/@prisma/client/runtime/edge.js",
      "**/node_modules/@prisma/client/runtime/edge-esm.js",
      "**/node_modules/@playwright/**/*",
      "**/node_modules/playwright/**/*",
      "**/node_modules/playwright-core/**/*",
      "**/node_modules/typescript/**/*",
      "**/node_modules/@types/**/*",
      "**/node_modules/eslint/**/*",
      "**/node_modules/@eslint/**/*",
      "**/node_modules/tsx/**/*",
      "../node_modules/@playwright/**/*",
      "../node_modules/playwright/**/*",
      "../node_modules/playwright-core/**/*",
      "../node_modules/.bin/**/*",
      "**/node_modules/.cache/**/*",
      "**/.turbo/**/*",
      "**/.next/cache/**/*",
    ],
  },
};

export default nextConfig;
