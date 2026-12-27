import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { HELP_AUDIENCES, type HelpAudience, type IHelpChunk } from "@/lib/models/HelpChunk";

/**
 * Tunji's help library (RAG). It is built only from product docs we write
 * in docs/assistant-kb/*.md, checked against what the code does (not
 * marketing copy). User data, records and chats never go in. checkChunks() is a second guard: the
 * index script (scripts/help-index.ts) refuses to write anything if a
 * chunk looks like a secret or personal data.
 *
 * Article format:
 *   ---
 *   audience: all | patient | doctor | admin
 *   ---
 *   # Article title
 *   ## A question or topic      <- each "##" section is one chunk
 *   Plain text answer.
 */

export const KB_DIR = "docs/assistant-kb";
export const MAX_CHUNK_CHARS = 1500;

export type HelpChunkInput = Omit<IHelpChunk, "hash"> & { hash: string };

const slug = (text: string) =>
  text
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "")
    .slice(0, 60);

function chunk(source: string, id: string, title: string, body: string, audience: HelpAudience): HelpChunkInput {
  // The title goes into the embedded text too, so a search for the topic finds it.
  const text = `${title}\n${body.trim()}`;
  const hash = createHash("sha256").update(`${audience}\n${text}`).digest("hex").slice(0, 16);
  return { _id: `${source}#${id}`, source, title, text, audience, hash };
}

/** Splits one article into chunks, one per "##" section. Throws on a malformed file. */
export function parseArticle(source: string, markdown: string): HelpChunkInput[] {
  const text = markdown.replace(/\r\n/g, "\n");
  const front = /^---\naudience:\s*(\w+)\s*\n---\n/.exec(text);
  const audience = front?.[1] as HelpAudience | undefined;
  if (!audience || !HELP_AUDIENCES.includes(audience)) {
    throw new Error(`${source}: start the file with "---", "audience: all|patient|doctor|admin", "---".`);
  }
  const rest = text.slice(front![0].length);
  const articleTitle = /^# (.+)$/m.exec(rest)?.[1].trim();
  if (!articleTitle) throw new Error(`${source}: add a "# Title" line.`);

  return rest
    .split(/^## /m)
    .slice(1)
    .map((section) => {
      const [heading, ...lines] = section.split("\n");
      return chunk(source, slug(heading), `${articleTitle}: ${heading.trim()}`, lines.join("\n"), audience);
    });
}

/** Every chunk of every article in docs/assistant-kb. */
export async function loadHelpLibrary(root = process.cwd()): Promise<HelpChunkInput[]> {
  const dir = path.join(root, KB_DIR);
  const files = (await readdir(dir)).filter((f) => f.endsWith(".md")).sort();
  const articles = await Promise.all(
    files.map(async (file) => parseArticle(file.replace(/\.md$/, ""), await readFile(path.join(dir, file), "utf8"))),
  );
  return articles.flat();
}

/**
 * Patterns that must never reach the help library. The library is product
 * docs only, so any hit is a mistake: a pasted key, a real phone number, a
 * test account. Names cannot be found by a pattern; the review of each
 * article covers those.
 */
const SENSITIVE: [string, RegExp][] = [
  ["an email address", /[\w.+-]+@[\w-]+\.[\w.-]+/],
  ["a hidden email address", /[\w.+-]+\s*[[(]\s*at\s*[\])]\s*[\w-]+\s*[[(]\s*dot\s*[\])]/i],
  ["a phone number", /(?:\+?234|\b0)[789][01]\d{8}\b/],
  ["a long number (phone, card, NIN or account)", /\d{7,}/],
  ["a database id", /\b[0-9a-f]{24}\b/i],
  ["a connection string", /\b(?:mongodb(?:\+srv)?|postgres(?:ql)?|mysql|redis):\/\//i],
  ["a link with a password", /\/\/[^\s/:@]+:[^\s/@]+@/],
  ["a private key", /-----BEGIN [A-Z ]*PRIVATE KEY-----/],
  ["a sign-in token", /\beyJ[\w-]{10,}\.[\w-]{10,}/],
  ["an API key", /\b(?:sk|pk|rk|gsk|ghp|gho|github_pat|xox[abprs]|AKIA|AIza|EAA|whsec|shpat)[-_]?[A-Za-z0-9_-]{16,}/],
  ["a secret setting name", /\b[A-Z][A-Z0-9_]*_(?:KEY|SECRET|TOKEN|PASSWORD|URI)\b/],
  ["a secret value", /\b(?:password|passwd|secret|api[ _-]?key|token)\s*[:=]\s*\S+/i],
  ["a password", /\b(?:password|passcode)\s+(?:is|was)\s*:?\s*(?=\S*\d)\S{6,}/i],
  ["random-looking text", /[A-Za-z0-9+/_-]{32,}/],
];

/**
 * Looks at the text twice: as written (after NFKC, which turns look-alike
 * characters such as fullwidth digits into plain ones), and with the
 * spaces and dashes between digits taken out, so "0803 123 4567" is seen
 * as the phone number it is.
 */
export function scanForSensitive(text: string): string[] {
  const plain = text.normalize("NFKC");
  const digitsJoined = plain.replace(/(\d)[\s.-]+(?=\d)/g, "$1");
  return SENSITIVE.filter(([, pattern]) => pattern.test(plain) || pattern.test(digitsJoined)).map(([name]) => name);
}

/** Everything wrong with the library. Empty means it is safe to index. */
export function checkChunks(chunks: HelpChunkInput[]): string[] {
  const problems: string[] = [];
  if (!chunks.length) problems.push("The help library is empty.");
  const seen = new Set<string>();
  for (const c of chunks) {
    if (seen.has(c._id)) problems.push(`${c._id}: two sections with the same heading.`);
    seen.add(c._id);
    const body = c.text.slice(c.title.length).trim();
    if (!body) problems.push(`${c._id}: the section is empty.`);
    if (c.text.length > MAX_CHUNK_CHARS) problems.push(`${c._id}: longer than ${MAX_CHUNK_CHARS} characters; split it.`);
    for (const hit of scanForSensitive(c.text)) problems.push(`${c._id}: looks like it holds ${hit}.`);
  }
  return problems;
}
