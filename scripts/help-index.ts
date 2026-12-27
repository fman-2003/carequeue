/**
 * Builds Tunji's help library (RAG) from docs/assistant-kb/*.md.
 *   npm run help:index -- --check          parse and scan only; writes nothing
 *   npm run help:index                     scan, sync the help_chunks collection, create the search index if missing
 *   npm run help:index -- --update-index   also push a changed index definition (for example a new model)
 *   npm run help:index -- --ask "how do I cancel" --as patient   try a search
 *
 * It stops before writing anything if a section looks like a secret or
 * personal data. Only changed sections are rewritten, so only those are
 * embedded again (Atlas embeds with Voyage AI and bills by token; the
 * first 200 million tokens are free).
 */
export {};

const arg = (name: string) => {
  const i = process.argv.indexOf(name);
  return i > 0 ? process.argv[i + 1] : undefined;
};

/** What Atlas reports for a search index (the driver types it loosely). */
type SearchIndexInfo = { name: string; status?: string; queryable?: boolean };

async function waitUntilQueryable(model: typeof import("@/lib/models/HelpChunk").default, name: string) {
  for (let i = 0; i < 60; i++) {
    const [index] = (await model.collection.listSearchIndexes(name).toArray()) as SearchIndexInfo[];
    if (index?.queryable) return true;
    if (i === 0) console.log(`Waiting for the search index (status: ${index?.status ?? "unknown"})...`);
    await new Promise((resolve) => setTimeout(resolve, 5000));
  }
  return false;
}

async function main() {
  const { loadHelpLibrary, checkChunks } = await import("@/lib/ai/help/kb");
  const chunks = await loadHelpLibrary();
  const problems = checkChunks(chunks);
  console.log(`${chunks.length} sections from ${new Set(chunks.map((c) => c.source)).size} sources.`);
  if (problems.length) {
    for (const problem of problems) console.error(`  x ${problem}`);
    console.error("Nothing was written. Fix the sections above and run it again.");
    process.exit(1);
  }
  if (process.argv.includes("--check")) {
    console.log("Check passed.");
    process.exit(0);
  }

  const { connectDB } = await import("@/lib/db");
  const { default: HelpChunk, HELP_INDEX, HELP_INDEX_DEFINITION } = await import("@/lib/models/HelpChunk");
  await connectDB();

  const saved = new Map((await HelpChunk.find().select("hash").lean()).map((d) => [d._id, d.hash]));
  const changed = chunks.filter((c) => saved.get(c._id) !== c.hash);
  const keep = new Set(chunks.map((c) => c._id));
  const stale = [...saved.keys()].filter((id) => !keep.has(id));
  if (changed.length) {
    await HelpChunk.bulkWrite(changed.map((c) => ({ replaceOne: { filter: { _id: c._id }, replacement: c, upsert: true } })));
  }
  if (stale.length) await HelpChunk.deleteMany({ _id: { $in: stale } });
  console.log(`${changed.length} written, ${stale.length} removed, ${chunks.length - changed.length} unchanged.`);

  const [index] = await HelpChunk.collection.listSearchIndexes(HELP_INDEX).toArray();
  if (!index) {
    await HelpChunk.createSearchIndex({ name: HELP_INDEX, type: "vectorSearch", definition: HELP_INDEX_DEFINITION });
    console.log(`Created the "${HELP_INDEX}" search index. Atlas now embeds every section.`);
  } else if (process.argv.includes("--update-index")) {
    await HelpChunk.updateSearchIndex(HELP_INDEX, HELP_INDEX_DEFINITION);
    console.log(`Updated the "${HELP_INDEX}" search index definition.`);
  }

  const question = arg("--ask");
  if (question) {
    if (!(await waitUntilQueryable(HelpChunk, HELP_INDEX))) {
      console.error("The index is still building. Try --ask again in a few minutes.");
      process.exit(1);
    }
    const role = (arg("--as") ?? "patient") as "patient" | "doctor" | "admin";
    const hits = await HelpChunk.aggregate([
      {
        $vectorSearch: {
          index: HELP_INDEX,
          path: "text",
          query: { text: question },
          filter: { audience: { $in: ["all", role] } },
          numCandidates: 60,
          limit: 3,
        },
      },
      { $project: { title: 1, audience: 1, score: { $meta: "vectorSearchScore" } } },
    ]);
    console.log(`Top sections for "${question}" as ${role}:`);
    for (const hit of hits) console.log(`  ${hit.score.toFixed(3)}  [${hit.audience}] ${hit.title}`);
    if (!hits.length) console.log("  (none)");
  }
  process.exit(0);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
