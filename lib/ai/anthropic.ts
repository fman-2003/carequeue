import Anthropic from "@anthropic-ai/sdk";

/** The chat model. Haiku 5.5 is the low-cost, fast model; see plan.md, Phase 5. */
export const CHAT_MODEL = "claude-haiku-5-5";

let client: Anthropic | null = null;

/**
 * One shared client, made on first use. The SDK reads ANTHROPIC_API_KEY
 * from the environment; making it lazily means a missing key fails the
 * chat request, not the whole build.
 */
export function anthropic(): Anthropic {
  client ??= new Anthropic();
  return client;
}

export { Anthropic };

/**
 * Turns thinking off. The spelling differs by model: Haiku 5.5 takes
 * "disabled", Sonnet 5.5 rejects that (400) and takes "between_tools".
 */
export function thinkingOff(model: string): Anthropic.ThinkingConfigParam {
  return model.startsWith("claude-sonnet-5-5") ? { type: "between_tools" } : { type: "disabled" };
}
