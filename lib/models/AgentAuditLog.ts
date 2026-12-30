import mongoose, { Schema } from "mongoose";

export const AUDIT_OUTCOMES = ["ok", "denied", "invalid", "error"] as const;
export type AuditOutcome = (typeof AUDIT_OUTCOMES)[number];

/**
 * One row per tool call Tunji makes: who asked, which tool, what it was
 * given and how it ended. The app only ever adds rows; no code path edits
 * or deletes them. No medical text is stored here, only ids and the input.
 * Rows are deleted after a year, like the record access log patients see.
 */
export interface IAgentAuditLog {
  userId: mongoose.Types.ObjectId;
  role: string;
  clinicId: mongoose.Types.ObjectId | null;
  tool: string;
  /** The tool input, cut short. Inputs are ids, dates and short choices. */
  input: string;
  /** The patient whose data the call touched, if any. */
  patientId: mongoose.Types.ObjectId | null;
  outcome: AuditOutcome;
  createdAt: Date;
}

const AgentAuditLogSchema = new Schema<IAgentAuditLog>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    role: { type: String, required: true },
    clinicId: { type: Schema.Types.ObjectId, ref: "Clinic", default: null },
    tool: { type: String, required: true },
    input: { type: String, default: "", maxlength: 300 },
    patientId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    outcome: { type: String, enum: AUDIT_OUTCOMES, required: true },
  },
  { timestamps: { createdAt: true, updatedAt: false } },
);

AgentAuditLogSchema.index({ userId: 1, createdAt: -1 });
/** TTL: MongoDB deletes each row a year after it was written. */
export const AUDIT_KEEP_SECONDS = 365 * 24 * 60 * 60;
AgentAuditLogSchema.index({ createdAt: 1 }, { expireAfterSeconds: AUDIT_KEEP_SECONDS });
AgentAuditLogSchema.index({ patientId: 1, createdAt: -1 }, { partialFilterExpression: { patientId: { $type: "objectId" } } });

export default (mongoose.models.AgentAuditLog as mongoose.Model<IAgentAuditLog>) ||
  mongoose.model<IAgentAuditLog>("AgentAuditLog", AgentAuditLogSchema);
