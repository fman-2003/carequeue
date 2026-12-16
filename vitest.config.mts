import path from "node:path";
import { defineConfig } from "vitest/config";

export default defineConfig({
  resolve: {
    alias: {
      "@": path.resolve(import.meta.dirname),
      // Next.js maps "server-only" to an empty file on the server. Tests run there too.
      "server-only": path.resolve(import.meta.dirname, "node_modules/next/dist/compiled/server-only/empty.js"),
    },
  },
  test: {
    environment: "jsdom",
    include: ["**/test/**/*.test.{ts,tsx}"],
    // Supplies the env vars the auth and notification modules assert on
    // at import time — see tests/setup.ts.
    setupFiles: ["./tests/setup.ts"],
    clearMocks: true,
    restoreMocks: true,
  },
});
