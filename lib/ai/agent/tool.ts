import "server-only";

import mongoose from "mongoose";
import { z } from "zod";
import type Anthropic from "@anthropic-ai/sdk";
import type { UserRole } from "@/lib/constants";
import type { RefBook } from "./refs";

/**
 * Who is asking, read from the database at the start of every message.
 * Tools take the user from here, never from what the model writes.
 */
export type AgentUser = {
  userId: string;
  role: UserRole;
  clinicId: string | null;
  name: string;
  preferredDoctorId: string | null;
  aiConsent: boolean;
};

export type ToolContext = {
  user: AgentUser;
  refs: RefBook;
  /** A tool sets this to the patient whose data it touched, for the audit log. */
  touched: { patientId: string | null };
};

/**
 * One thing Tunji can do. `input` is a Zod schema: it becomes the JSON
 * schema the model sees, and the same schema checks what the model sends
 * before `run` is called. `run` returns plain text for the model.
 */
export type AgentTool<S extends z.ZodObject = z.ZodObject> = {
  name: string;
  /** Say when to call it, not only what it does: the model picks tools by this. */
  description: string;
  roles: readonly UserRole[];
  input: S;
  /**
   * The result holds health record data. A reply that used it is not kept
   * in the chat history, so later questions fetch the record again with
   * the live access and consent checks.
   */
  readsRecords?: boolean;
  /** Input fields that may hold personal details: the audit log keeps only their length. */
  freeText?: readonly string[];
  run: (input: z.output<S>, ctx: ToolContext) => Promise<string>;
};

export const defineTool = <S extends z.ZodObject>(tool: AgentTool<S>) => tool;

/**
 * A refusal the model may read and pass on, like "Choose your clinic first".
 * Any other error becomes a plain "that did not work", so no internals leak.
 */
export class ToolError extends Error {}

/** Shared input pieces. */
export const ymd = z.iso.date().describe("A day as YYYY-MM-DD");
export const range = z.enum(["7d", "30d", "90d"]).describe("The period: the last 7, 30 or 90 days");

/**
 * Keys strict tool schemas do not take. The Zod schema still checks them
 * on our side, so nothing is lost by leaving them out of what is sent.
 */
const UNSUPPORTED = new Set([
  "$schema",
  "pattern",
  "minimum",
  "maximum",
  "exclusiveMinimum",
  "exclusiveMaximum",
  "multipleOf",
  "minLength",
  "maxLength",
  "minItems",
  "maxItems",
]);

function clean(node: unknown): unknown {
  if (Array.isArray(node)) return node.map(clean);
  if (!node || typeof node !== "object") return node;
  return Object.fromEntries(
    Object.entries(node)
      .filter(([key]) => !UNSUPPORTED.has(key))
      .map(([key, value]) => [key, clean(value)]),
  );
}

/** The tool as the API wants it. `strict` makes the model's input match the schema. */
export function toApiTool(tool: AgentTool): Anthropic.Tool {
  return {
    name: tool.name,
    description: tool.description,
    strict: true,
    input_schema: clean(z.toJSONSchema(tool.input)) as Anthropic.Tool.InputSchema,
  };
}

/** True when the value is a real ObjectId (or its hex text), never an object like {$ne: null}. */
export const isId = (value: unknown): value is string | mongoose.Types.ObjectId => mongoose.isObjectIdOrHexString(value);

/**
 * What an offer_ tool returns. Nothing has happened yet: the marker becomes
 * a button, and only the user's tap runs the action, through the same API
 * route (and checks) as the dashboard.
 */
export const buttonReady = (ref: string) =>
  `Button ready: [[${ref}]]. Put this marker on its own line in your reply and tell the user to tap the button to confirm. Nothing has been done yet.`;
