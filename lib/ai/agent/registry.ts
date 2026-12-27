import "server-only";

import type Anthropic from "@anthropic-ai/sdk";
import AgentAuditLog, { type AuditOutcome } from "@/lib/models/AgentAuditLog";
import type { UserRole } from "@/lib/constants";
import { toApiTool, ToolError, type AgentTool, type ToolContext } from "./tool";
import { PATIENT_TOOLS } from "./tools/patient";
import { DOCTOR_TOOLS } from "./tools/doctor";
import { ADMIN_TOOLS } from "./tools/admin";
import { HELP_TOOLS } from "./tools/help";

/** A tool result longer than this is cut; no tool should come near it. */
const MAX_RESULT_CHARS = 8000;

const ALL_TOOLS: AgentTool[] = [...PATIENT_TOOLS, ...DOCTOR_TOOLS, ...ADMIN_TOOLS, ...HELP_TOOLS] as AgentTool[];

/**
 * Each role sees only its own tools. A patient's request never even
 * reaches the model with an admin tool in the list. Sorted by name, so
 * the list is the same bytes every time and stays in the prompt cache.
 */
const BY_ROLE = new Map<UserRole, AgentTool[]>(
  (["patient", "doctor", "admin"] as const).map((role) => [
    role,
    ALL_TOOLS.filter((t) => t.roles.includes(role)).sort((a, b) => a.name.localeCompare(b.name)),
  ]),
);
const API_TOOLS = new Map<UserRole, Anthropic.Tool[]>([...BY_ROLE].map(([role, tools]) => [role, tools.map(toApiTool)]));

export const toolsFor = (role: UserRole) => BY_ROLE.get(role) ?? [];
export const apiToolsFor = (role: UserRole) => API_TOOLS.get(role) ?? [];

const result = (block: Anthropic.ToolUseBlock, content: string, isError = false): Anthropic.ToolResultBlockParam => ({
  type: "tool_result",
  tool_use_id: block.id,
  content: content.slice(0, MAX_RESULT_CHARS),
  ...(isError && { is_error: true }),
});

/**
 * Runs one tool call from the model. The model's output is untrusted, so:
 * the tool must belong to the user's role (checked again here, not only
 * by what the model was shown), the input must pass the tool's Zod schema,
 * and every call is written to the audit log. If the audit row cannot be
 * written, the result is withheld: no data reaches the model unlogged.
 */
export async function runTool(
  block: Anthropic.ToolUseBlock,
  base: Omit<ToolContext, "touched">,
): Promise<Anthropic.ToolResultBlockParam> {
  // Each call gets its own record of what it touched, so calls run side by side cannot mix them up.
  const ctx: ToolContext = { ...base, touched: { patientId: null } };
  const tool = toolsFor(ctx.user.role).find((t) => t.name === block.name);
  const audit = (outcome: AuditOutcome) =>
    AgentAuditLog.create({
      userId: ctx.user.userId,
      role: ctx.user.role,
      clinicId: ctx.user.clinicId,
      tool: block.name.slice(0, 60),
      input: JSON.stringify(block.input ?? {}).slice(0, 300),
      patientId: ctx.touched.patientId,
      outcome,
    });

  if (!tool || !tool.roles.includes(ctx.user.role)) {
    await audit("denied").catch(logAuditFailure);
    return result(block, "This tool is not available for this user's role.", true);
  }

  const parsed = tool.input.safeParse(block.input);
  if (!parsed.success) {
    await audit("invalid").catch(logAuditFailure);
    return result(block, `Invalid input: ${parsed.error.issues.map((i) => `${i.path.join(".") || "input"} ${i.message}`).join("; ")}`, true);
  }

  let content: string;
  let outcome: AuditOutcome = "ok";
  try {
    content = await tool.run(parsed.data, ctx);
  } catch (err) {
    outcome = err instanceof ToolError ? "denied" : "error";
    // Only the tool's name: an error message could carry patient data.
    if (outcome === "error") console.error(`[tunji] tool ${tool.name} failed`, err instanceof Error ? err.name : "unknown");
    content = err instanceof ToolError ? err.message : "That did not work. Please try again in a moment.";
  }

  try {
    await audit(outcome);
  } catch (err) {
    logAuditFailure(err);
    return result(block, "That did not work. Please try again in a moment.", true);
  }
  return result(block, content, outcome !== "ok");
}

function logAuditFailure(err: unknown) {
  console.error("[tunji] audit write failed", err instanceof Error ? err.name : "unknown");
}
