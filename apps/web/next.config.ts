import path from "node:path";
import { withSentryConfig } from "@sentry/nextjs/config";
import type { NextConfig } from "next";

const cspDirectives = [
  "default-src 'self'",
  // Development uses eval-based source maps and a websocket client for Fast Refresh.
  // Keep production strict and only relax CSP for local dev.
  process.env.NODE_ENV === "production"
    ? "script-src 'self' 'unsafe-inline'"
    : "script-src 'self' 'unsafe-inline' 'unsafe-eval'",
  // Next.js SSR injects inline styles; 'unsafe-inline' is required for now.
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  process.env.NODE_ENV === "production"
    ? "connect-src 'self'"
    : "connect-src 'self' ws: wss: http: https:",
  "frame-ancestors 'none'",
  "form-action 'self'",
  "base-uri 'self'",
  "object-src 'none'",
  // Only in production — in development the app runs on http://localhost,
  // and upgrade-insecure-requests would make browsers try HTTPS, breaking dev.
  ...(process.env.NODE_ENV === "production" ? ["upgrade-insecure-requests"] : [])
];

const securityHeaders = [
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "X-XSS-Protection", value: "0" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=()" },
  { key: "Content-Security-Policy", value: cspDirectives.join("; ") },
  ...(process.env.NODE_ENV === "production"
    ? [{ key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains; preload" }]
    : []
  )
];

const nextConfig: NextConfig = {
  output: "standalone",
  outputFileTracingIncludes: {
    "/api/workspace/filled-return": ["../../forms/blank/**/*"],
    "/api/workspace/paper-rehearsal-blank": [
      "../../forms/blank/{2025,2026}/f1040v.pdf",
      "../../forms/blank/2026/f1040s3a-draft.pdf",
      "../../forms/blank/2025/f2441.pdf", "../../forms/blank/2026/f2441-draft.pdf",
      "../../forms/blank/{2025,2026}/f1040sc.pdf", "../../forms/blank/{2025,2026}/f1040sse.pdf", "../../forms/blank/{2025,2026}/f1040s2.pdf",
      "../../forms/blank/2025/f1040sa.pdf", "../../forms/blank/2026/f1040sa-draft.pdf",
      "../../forms/blank/2025/f8995.pdf", "../../forms/blank/2026/f8995-draft.pdf",
      "../../forms/blank/2025/f1040s1a.pdf",
      "../../forms/blank/2026/f1040s1a.pdf",
      "../../forms/blank/2025/f1040sd.pdf", "../../forms/blank/2026/f1040sd-draft.pdf",
      "../../forms/blank/{2025,2026}/f1040.pdf", "../../forms/blank/{2025,2026}/f1040s1.pdf", "../../forms/blank/{2025,2026}/f1040sb.pdf", "../../forms/blank/{2025,2026}/f1040s8.pdf", "../../forms/blank/{2025,2026}/f1040sei.pdf",
      "../../forms/blank/{2025,2026}/f1040s3.pdf", "../../forms/blank/{2025,2026}/f8863.pdf", "../../forms/blank/2025/f8962.pdf", "../../forms/blank/{2025,2026}/f8880.pdf", "../../forms/blank/{2025,2026}/f8889.pdf", "../../forms/blank/2025/pa-40.pdf",
      "../../forms/blank/2025/oh-unreimbursed-medical-worksheet.pdf",
      "../../forms/blank/2025/oh-it1040-bundle.pdf", "../../forms/blank/2025/oh-sd100-bundle.pdf", "../../forms/blank/2025/oh-it-nrc.pdf", "../../forms/blank/2025/pa-40-w2-rw.pdf",
      "../../forms/blank/2025/pa-schedule-sp.pdf", "../../forms/blank/2025/pa-schedule-a.pdf", "../../forms/blank/2025/pa-schedule-c.pdf", "../../forms/blank/2025/pa-schedule-g-l.pdf",
    ],
  },
  poweredByHeader: false,
  reactStrictMode: true,
  compress: true,
  experimental: {
    // Release webpack memory before the separate TypeScript build check.
    webpackBuildWorker: true,
    webpackMemoryOptimizations: true,
    optimizePackageImports: ["@tax-engine/contracts", "@tax-engine/engine"],
  },
  allowedDevOrigins: ["127.0.0.1"],
  transpilePackages: ["@tax-engine/engine", "@tax-engine/contracts"],
  async headers() {
    return [
      {
        source: "/(.*)",
        headers: securityHeaders
      },
      {
        source: "/account/recover",
        headers: [
          { key: "Referrer-Policy", value: "no-referrer" },
          { key: "Cache-Control", value: "private, no-store, max-age=0" },
          { key: "X-Robots-Tag", value: "noindex, nofollow" },
        ],
      }
    ];
  },
  webpack(config) {
    config.resolve.alias = {
      ...config.resolve.alias,
      "@/app": path.resolve(__dirname, "./src/app"),
      "@/components": path.resolve(__dirname, "./src/components"),
      "@/lib": path.resolve(__dirname, "./src/lib"),
      "@/engine": path.resolve(__dirname, "../../src/engine"),
      "@/ingest": path.resolve(__dirname, "../../src/ingest"),
      "@/models": path.resolve(__dirname, "../../src/models"),
      "@/utils": path.resolve(__dirname, "../../src/utils")
    };
    config.resolve.extensionAlias = {
      ...config.resolve.extensionAlias,
      ".js": [".ts", ".tsx", ".js"],
      ".mjs": [".mts", ".mjs"],
      ".cjs": [".cts", ".cjs"]
    };

    return config;
  }
};

const shouldUploadSentrySourceMaps = Boolean(
  process.env.SENTRY_AUTH_TOKEN
  && process.env.SENTRY_ORG
  && process.env.SENTRY_PROJECT
);

export default withSentryConfig(nextConfig, {
  org: process.env.SENTRY_ORG,
  project: process.env.SENTRY_PROJECT,
  authToken: process.env.SENTRY_AUTH_TOKEN,
  telemetry: false,
  silent: !process.env.CI,
  tunnelRoute: "/monitoring",
  sourcemaps: {
    disable: !shouldUploadSentrySourceMaps
  },
  webpack: {
    autoInstrumentServerFunctions: true,
    autoInstrumentMiddleware: true,
    autoInstrumentAppDirectory: true,
    treeshake: {
      removeDebugLogging: true
    }
  }
});
