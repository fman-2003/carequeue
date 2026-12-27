import mongoose from "mongoose";
import { vi } from "vitest";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import Notification, { type INotification } from "@/lib/models/Notification";
import type { NotificationType } from "@/lib/notifications/catalog";
import { addDays, lagosToday, weekday } from "@/lib/utils/time";

export const PASSWORD = "test-password-1";

const CLINIC_HOURS = {
  openingTime: "08:00",
  closingTime: "16:00",
  slotDurationMinutes: 30,
  workingDays: [1, 2, 3, 4, 5],
};

/** Removes every document, keeping the indexes. */
export async function clearDatabase() {
  const collections = await mongoose.connection.db!.collections();
  await Promise.all(collections.map((c) => c.deleteMany({})));
}

/**
 * Two clinics. Clinic A: an admin, two doctors, four patients.
 * Clinic B: an admin and one doctor.
 */
export async function seedTwoClinics() {
  await clearDatabase();

  const makeUser = (role: string, name: string, clinicId: unknown = null) =>
    User.create({ name, email: `${name.toLowerCase().replace(/\s/g, ".")}@it.test`, password: PASSWORD, role, clinicId });

  const adminA = await makeUser("admin", "Admin A");
  const adminB = await makeUser("admin", "Admin B");
  const clinicA = await Clinic.create({ name: "Clinic A", address: "Street A", phone: "+2340000000001", email: "a@it.test", state: "Kwara", lga: "Ilorin West", adminId: adminA._id, ...CLINIC_HOURS });
  const clinicB = await Clinic.create({ name: "Clinic B", address: "Street B", phone: "+2340000000002", email: "b@it.test", state: "Lagos", lga: "Eti-Osa", adminId: adminB._id, ...CLINIC_HOURS });
  await User.updateOne({ _id: adminA._id }, { clinicId: clinicA._id });
  await User.updateOne({ _id: adminB._id }, { clinicId: clinicB._id });

  const doctorA1 = await makeUser("doctor", "Doctor A1", clinicA._id);
  const doctorA2 = await makeUser("doctor", "Doctor A2", clinicA._id);
  const doctorB1 = await makeUser("doctor", "Doctor B1", clinicB._id);
  const patients = await Promise.all([1, 2, 3, 4].map((n) => makeUser("patient", `Patient ${n}`, clinicA._id)));

  const id = (doc: { _id: unknown }) => String(doc._id);
  return {
    clinicA: { id: id(clinicA), hours: CLINIC_HOURS },
    clinicB: { id: id(clinicB), hours: CLINIC_HOURS },
    adminA: { userId: id(adminA), role: "admin", clinicId: id(clinicA) },
    adminB: { userId: id(adminB), role: "admin", clinicId: id(clinicB) },
    doctorA1: { userId: id(doctorA1), role: "doctor", clinicId: id(clinicA) },
    doctorA2: { userId: id(doctorA2), role: "doctor", clinicId: id(clinicA) },
    doctorB1: { userId: id(doctorB1), role: "doctor", clinicId: id(clinicB) },
    patients: patients.map((p) => ({ userId: id(p), role: "patient", clinicId: id(clinicA) })),
  };
}

/** The n-th working day (Mon to Fri) from today, as "YYYY-MM-DD". n = 1 is the next one. */
export function workingDay(n: number) {
  let day = lagosToday();
  let found = 0;
  while (found < n) {
    day = addDays(day, 1);
    if (weekday(day) >= 1 && weekday(day) <= 5) found++;
  }
  return day;
}

/**
 * The newest item of a type for a person, about one record if given.
 * Notifications are made in the background, so this waits for it.
 */
export function itemFor(userId: string, type: NotificationType, refId?: unknown) {
  return vi.waitFor(
    async () => {
      const item = await Notification.findOne({ userId, type, ...(refId ? { "ref.id": refId } : {}) })
        .sort({ createdAt: -1 })
        .lean<INotification>();
      if (!item) throw new Error(`No ${type} item yet`);
      return item;
    },
    { timeout: 15_000, interval: 200 },
  );
}

/** The HTTP status an AppError carries, 200 if the call succeeded. */
export async function statusOf(promise: Promise<unknown>) {
  return promise.then(
    () => 200,
    (err: { status?: number }) => err.status ?? 500,
  );
}
