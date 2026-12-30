/**
 * Lets scripts load server code that starts with `import "server-only"`.
 * Next.js maps that import to an empty file on the server; outside Next
 * (tsx scripts) nothing does, so this preload does the same mapping, like
 * the `server-only` alias in vitest.config.mts. Use it with
 *   node --import ./scripts/server-only.mjs --import tsx scripts/<name>.ts
 * `registerHooks` (Node 22.15+) covers both `require` and `import`.
 */
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import path from "node:path";

const empty = pathToFileURL(path.resolve("node_modules/next/dist/compiled/server-only/empty.js")).href;

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "server-only") return { url: empty, shortCircuit: true };
    return nextResolve(specifier, context);
  },
});
