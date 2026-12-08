import path from "node:path";
import { defineConfig } from "vitest/config";

/**
 * Integration tests: real MongoDB, real indexes, real transactions.
 * They cover what mocks cannot prove: two requests racing for one slot,
 * a clinic change that must all happen or not at all.
 *
 * Run with `npm run test:integration`. Each run uses its own throwaway
 * database on the cluster in MONGODB_URI and drops it at the end.
 */
export default defineConfig({
  resolve: {
    alias: { "@": path.resolve(import.meta.dirname) },
  },
  test: {
    environment: "node",
    include: ["tests/integration/**/*.test.ts"],
    setupFiles: ["./tests/integration/setup.ts"],
    // One file at a time: they share one database.
    fileParallelism: false,
    testTimeout: 60_000,
    hookTimeout: 120_000,
  },
});
