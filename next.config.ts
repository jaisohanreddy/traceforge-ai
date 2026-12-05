import type { NextConfig } from "next";
import { parseAllowedDevOrigins } from "./src/lib/dev-origins";

const isDev = process.env.NODE_ENV !== "production";

/**
 * Content Security Policy.
 *
 * - `connect-src 'self'`: the browser refuses network requests to any other
 *   origin, which technically enforces that uploaded logs never leave the app.
 * - `script-src 'unsafe-inline'`: required by Next.js inline bootstrap scripts
 *   for statically prerendered pages (nonces would force dynamic rendering of
 *   every page). `'unsafe-eval'` is added only in development for React
 *   debugging tooling.
 * - `worker-src 'self' blob:`: the analysis Web Worker is a same-origin chunk.
 */
const contentSecurityPolicy = [
  "default-src 'self'",
  `script-src 'self' 'unsafe-inline'${isDev ? " 'unsafe-eval'" : ""}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data: blob:",
  "font-src 'self'",
  "connect-src 'self'",
  "worker-src 'self' blob:",
  "object-src 'none'",
  "base-uri 'self'",
  "form-action 'self'",
  "frame-ancestors 'none'",
  ...(isDev ? [] : ["upgrade-insecure-requests"]),
].join("; ");

const securityHeaders = [
  { key: "Content-Security-Policy", value: contentSecurityPolicy },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(), microphone=(), geolocation=(), payment=(), usb=()" },
  { key: "Cross-Origin-Opener-Policy", value: "same-origin" },
  { key: "Strict-Transport-Security", value: "max-age=63072000; includeSubDomains" },
];

const nextConfig: NextConfig = {
  reactStrictMode: true,
  poweredByHeader: false,
  // Self-contained server bundle for the Cloud Run container image.
  output: "standalone",
  // Development only: hosts other than localhost allowed to load dev resources
  // (for example, opening the dev server through a LAN address). Opt-in.
  allowedDevOrigins: parseAllowedDevOrigins(process.env.ALLOWED_DEV_ORIGINS),
  async headers() {
    return [{ source: "/:path*", headers: securityHeaders }];
  },
  // The app is now a single guided workflow at "/". Earlier dashboard routes
  // redirect there so existing links keep working.
  async redirects() {
    return ["/incidents", "/incidents/:id", "/logs", "/runbooks"].map((source) => ({
      source,
      destination: "/",
      permanent: false,
    }));
  },
};

export default nextConfig;
