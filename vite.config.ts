import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import tailwindcss from "@tailwindcss/vite";
import { fileURLToPath } from "node:url";

const srcDir = fileURLToPath(new URL("./src", import.meta.url));
const sharedDir = fileURLToPath(new URL("./shared", import.meta.url));

// Mirrors the server's Content-Security-Policy header. A meta tag keeps script-src and
// related limits enforced even when a hosting proxy rewrites or strips response headers.
// frame-ancestors cannot be set from a meta tag, so X-Frame-Options and the CSP header
// remain the clickjacking protection on the app server.
const META_CSP = [
  "default-src 'self'",
  "base-uri 'self'",
  "connect-src 'self'",
  "font-src 'self'",
  "form-action 'self'",
  "frame-src 'none'",
  "img-src 'self' data:",
  "manifest-src 'self'",
  "media-src 'none'",
  "object-src 'none'",
  "script-src 'self'",
  "script-src-attr 'none'",
  "style-src 'self' 'unsafe-inline'",
  "worker-src 'none'",
].join("; ");

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    {
      name: "spare-meta-csp",
      apply: "build",
      transformIndexHtml() {
        return [
          {
            tag: "meta",
            attrs: { "http-equiv": "Content-Security-Policy", content: META_CSP },
            injectTo: "head-prepend",
          },
        ];
      },
    },
  ],
  resolve: {
    alias: {
      "@": srcDir,
      "@shared": sharedDir,
    },
  },
  build: {
    outDir: "dist/client",
    emptyOutDir: true,
    sourcemap: false,
    // Keep every font and other asset as a same-origin file so the strict
    // font-src 'self' / img-src policy does not block inlined data: URLs.
    assetsInlineLimit: 0,
  },
  server: {
    proxy: {
      "/api": "http://127.0.0.1:3000",
    },
  },
});
