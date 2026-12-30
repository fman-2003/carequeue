/**
 * Every model in one list, for scripts that work on all collections
 * (index sync, seeding).
 */
import AgentAuditLog from "@/lib/models/AgentAuditLog";
import Appointment from "@/lib/models/Appointment";
import ChatSession from "@/lib/models/ChatSession";
import Clinic from "@/lib/models/Clinic";
import ClinicTransfer from "@/lib/models/ClinicTransfer";
import DoctorRequest from "@/lib/models/DoctorRequest";
import InboundMessage from "@/lib/models/InboundMessage";
import InviteCode from "@/lib/models/InviteCode";
import MedicalDocument from "@/lib/models/MedicalDocument";
import MedicalProfile from "@/lib/models/MedicalProfile";
import Notification from "@/lib/models/Notification";
import PredictionModel from "@/lib/models/PredictionModel";
import RecordAccessLog from "@/lib/models/RecordAccessLog";
import Setting from "@/lib/models/Setting";
import User from "@/lib/models/User";
import VisitRecord from "@/lib/models/VisitRecord";
import Waitlist from "@/lib/models/Waitlist";

export const ALL_MODELS = [
  AgentAuditLog,
  Appointment,
  ChatSession,
  Clinic,
  ClinicTransfer,
  DoctorRequest,
  InboundMessage,
  InviteCode,
  MedicalDocument,
  MedicalProfile,
  Notification,
  PredictionModel,
  RecordAccessLog,
  Setting,
  User,
  VisitRecord,
  Waitlist,
];

/**
 * Makes each collection's indexes match its schema: creates missing ones
 * and drops ones the schema no longer has (for example the old waitlist
 * `position` index). Unique indexes fail to build if the data already
 * has duplicates, so the error names the collection.
 */
export async function syncAllIndexes(log = console.log) {
  for (const model of ALL_MODELS) {
    try {
      const dropped = await model.syncIndexes();
      log(`indexes ok: ${model.collection.collectionName}${dropped.length ? ` (dropped ${dropped.join(", ")})` : ""}`);
    } catch (err) {
      throw new Error(`Index sync failed on ${model.collection.collectionName}: ${(err as Error).message}`);
    }
  }
}
