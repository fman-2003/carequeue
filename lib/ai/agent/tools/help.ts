import { z } from "zod";
import { connectDB } from "@/lib/db";
import HelpChunk, { HELP_INDEX, type HelpAudience } from "@/lib/models/HelpChunk";
import { ROLES } from "@/lib/constants";
import { defineTool } from "../tool";

const RESULTS = 3;
/**
 * Below this score a section is not about the question. Measured on the
 * library with voyage-4-lite: real matches score 0.73 to 0.79, off-topic
 * questions ("the weather in Lagos") 0.63 at most.
 */
const MIN_SCORE = 0.65;

type Hit = { title: string; text: string };

/**
 * Semantic search: Atlas embeds the question with the same model as the
 * library and returns the closest sections. `filter` runs before the
 * search, so a role never gets another role's articles.
 */
function vectorSearch(question: string, audience: HelpAudience[]) {
  return HelpChunk.aggregate<Hit & { score: number }>([
    {
      $vectorSearch: {
        index: HELP_INDEX,
        path: "text",
        query: { text: question },
        filter: { audience: { $in: audience } },
        numCandidates: 60,
        limit: RESULTS,
      },
    },
    { $project: { _id: 0, title: 1, text: 1, score: { $meta: "vectorSearchScore" } } },
  ]);
}

const STOP_WORDS = new Set(["the", "and", "can", "how", "what", "when", "who", "does", "you", "your", "for", "with", "this", "that", "are", "get"]);
const wordsOf = (text: string) => new Set((text.toLowerCase().match(/[a-z]{3,}/g) ?? []).filter((w) => !STOP_WORDS.has(w)));

/**
 * The fallback when vector search fails or finds nothing at all (no index
 * yet, a rate limit): ranks sections by shared words. The library
 * is a few dozen sections, so reading them all is cheap.
 */
async function keywordSearch(question: string, audience: HelpAudience[]): Promise<Hit[]> {
  const words = wordsOf(question);
  const chunks = await HelpChunk.find({ audience: { $in: audience } }).select("title text").lean<Hit[]>();
  return chunks
    .map((c) => ({ c, score: [...wordsOf(c.text)].filter((w) => words.has(w)).length }))
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, RESULTS)
    .map(({ c }) => ({ title: c.title, text: c.text }));
}

/**
 * "How does CareQueue work?" answers from the help library. The library
 * holds product docs only, never data about a person, so every role has
 * this tool; each role gets only the sections meant for all users or for
 * its own role.
 */
export const searchHelp = defineTool({
  name: "search_help",
  description:
    "Search CareQueue's help library: how booking, the waitlist, clinic changes, records and privacy, WhatsApp messages, " +
    "settings, accounts and Tunji itself work. Call this for any question about how CareQueue works or what its rules are, " +
    "and answer only from what it returns. It holds no data about any person.",
  roles: ROLES,
  input: z.object({
    question: z.string().trim().min(3).max(300).describe("The question in a few words, in English"),
  }),
  freeText: ["question"],
  async run({ question }, { user }) {
    await connectDB();
    const audience: HelpAudience[] = ["all", user.role];
    const found = await vectorSearch(question, audience).catch((err) => {
      // Only the error's name: the question could hold personal details.
      console.error("[tunji] help vector search failed", err instanceof Error ? err.name : "unknown");
      return [];
    });
    // Results that all score low mean "not in the library", not "search broken": no fallback then.
    const hits: Hit[] = found.length ? found.filter((h) => h.score >= MIN_SCORE) : await keywordSearch(question, audience);
    if (!hits.length) return "No help section matches this question.";
    return hits.map((h) => h.text).join("\n\n---\n\n");
  },
});

export const HELP_TOOLS = [searchHelp];
