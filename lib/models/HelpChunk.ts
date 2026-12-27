import mongoose, { Schema } from "mongoose";

/**
 * One section of Tunji's help library (RAG): product docs only, never
 * user data (see lib/ai/help/kb.ts). Written only by
 * `npm run help:index`, never by the app. Left out of ALL_MODELS on
 * purpose: the seed script empties every model in that list.
 *
 * Atlas makes and stores the vectors itself (Automated Embedding): the
 * search index below embeds `text` with a Voyage AI model, and a query
 * sends plain text. No embedding code or extra API key on our side.
 */
export const HELP_AUDIENCES = ["all", "patient", "doctor", "admin"] as const;
export type HelpAudience = (typeof HELP_AUDIENCES)[number];

export interface IHelpChunk {
  /** "<file>#<section>", stable while the heading stays the same. */
  _id: string;
  source: string;
  title: string;
  text: string;
  audience: HelpAudience;
  /** Of the text and audience: the index script rewrites a chunk only when this changes. */
  hash: string;
}

export const HELP_INDEX = "help_search";
export const HELP_EMBED_MODEL = "voyage-4-lite";

/** The Atlas Vector Search index: embed `text`, and allow filtering by `audience`. */
export const HELP_INDEX_DEFINITION = {
  fields: [
    { type: "autoEmbed", modality: "text", path: "text", model: HELP_EMBED_MODEL },
    { type: "filter", path: "audience" },
  ],
};

const HelpChunkSchema = new Schema<IHelpChunk>(
  {
    _id: { type: String, required: true },
    source: { type: String, required: true },
    title: { type: String, required: true },
    text: { type: String, required: true },
    audience: { type: String, enum: HELP_AUDIENCES, required: true },
    hash: { type: String, required: true },
  },
  { collection: "help_chunks", versionKey: false },
);

export default (mongoose.models.HelpChunk as mongoose.Model<IHelpChunk>) ||
  mongoose.model<IHelpChunk>("HelpChunk", HelpChunkSchema);
