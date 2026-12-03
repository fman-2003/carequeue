import { beforeAll, describe, expect, it } from "vitest";
import Appointment from "@/lib/models/Appointment";
import User from "@/lib/models/User";
import { getAnalytics, type AdminAnalytics, type DoctorAnalytics, type PatientAnalytics } from "@/lib/services/analytics.service";
import { addDays, lagosToday } from "@/lib/utils/time";
import { seedTwoClinics, workingDay } from "./fixtures";

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;

const at = (ymd: string) => new Date(`${ymd}T00:00:00Z`);

beforeAll(async () => {
  world = await seedTwoClinics();
  const [p1, p2, p3, p4] = world.patients;
  const today = lagosToday();
  const base = { clinicId: world.clinicA.id };

  // This 7-day period: 3 completed, 1 no-show, 1 cancelled, all 10:00 Lagos.
  // Previous 7 days: 1 completed, 1 no-show.
  await Appointment.create([
    { ...base, patientId: p1.userId, doctorId: world.doctorA1.userId, date: at(addDays(today, -1)), timeSlot: "10:00 - 10:30", status: "completed" },
    { ...base, patientId: p2.userId, doctorId: world.doctorA1.userId, date: at(addDays(today, -2)), timeSlot: "10:00 - 10:30", status: "completed" },
    { ...base, patientId: p3.userId, doctorId: world.doctorA2.userId, date: at(addDays(today, -2)), timeSlot: "10:00 - 10:30", status: "completed" },
    { ...base, patientId: p4.userId, doctorId: world.doctorA1.userId, date: at(addDays(today, -3)), timeSlot: "10:00 - 10:30", status: "no-show" },
    { ...base, patientId: p1.userId, doctorId: world.doctorA2.userId, date: at(addDays(today, -4)), timeSlot: "10:00 - 10:30", status: "cancelled" },
    { ...base, patientId: p2.userId, doctorId: world.doctorA1.userId, date: at(addDays(today, -9)), timeSlot: "09:00 - 09:30", status: "completed" },
    { ...base, patientId: p3.userId, doctorId: world.doctorA1.userId, date: at(addDays(today, -10)), timeSlot: "09:00 - 09:30", status: "no-show" },
    // Upcoming, high risk: one for a patient who will move clinic.
    { ...base, patientId: p4.userId, doctorId: world.doctorA1.userId, date: at(workingDay(3)), timeSlot: "11:00 - 11:30", status: "confirmed", noShowRisk: 0.9 },
    { ...base, patientId: p3.userId, doctorId: world.doctorA2.userId, date: at(workingDay(3)), timeSlot: "11:00 - 11:30", status: "pending", noShowRisk: 0.2 },
  ]);
  // p4 moves away (directly, the transfer rules are tested elsewhere).
  await User.updateOne({ _id: p4.userId }, { clinicId: world.clinicB.id });
});

describe("admin analytics", () => {
  it("counts the period and the one before it", async () => {
    const a = (await getAnalytics(world.adminA, "7d")) as AdminAnalytics;
    expect(a.kpis.bookings).toEqual({ value: 4, previous: 2 });
    expect(a.kpis.noShowRate.value).toBeCloseTo(1 / 4);
    expect(a.kpis.noShowRate.previous).toBeCloseTo(1 / 2);
    expect(a.kpis.cancellationRate.value).toBeCloseTo(1 / 5);
    expect(a.statusSplit.find((s) => s.status === "completed")?.count).toBe(3);
  });

  it("gives one trend point per day, with the matching previous day", async () => {
    const a = (await getAnalytics(world.adminA, "7d")) as AdminAnalytics;
    expect(a.trend).toHaveLength(7);
    expect(a.trend.at(-1)?.date).toBe(lagosToday());
    expect(a.trend.reduce((sum, d) => sum + d.count, 0)).toBe(4);
    expect(a.trend.reduce((sum, d) => sum + d.previous, 0)).toBe(2);
  });

  it("puts bookings in the right Lagos hour (the old heatmap was always empty)", async () => {
    const a = (await getAnalytics(world.adminA, "7d")) as AdminAnalytics;
    expect(a.peakHours.cells.every((c) => c.hour === 10)).toBe(true);
    expect(a.peakHours.cells.reduce((sum, c) => sum + c.count, 0)).toBe(4);
  });

  it("splits by doctor and hides the name of a patient who moved", async () => {
    const a = (await getAnalytics(world.adminA, "7d")) as AdminAnalytics;
    const a1 = a.doctors.find((d) => d.doctorId === world.doctorA1.userId);
    expect(a1).toMatchObject({ bookings: 3 });
    expect(a1?.noShowRate).toBeCloseTo(1 / 3);

    expect(a.risk.bands.find((b) => b.band === "high")?.count).toBe(1);
    expect(a.risk.highest).toHaveLength(1);
    expect((a.risk.highest[0].patientId as { name: string }).name).toBe("Transferred patient");
  });
});

describe("doctor and patient analytics", () => {
  it("shows a doctor only their own bookings", async () => {
    const d = (await getAnalytics(world.doctorA2, "7d")) as DoctorAnalytics;
    expect(d.kpis.bookings.value).toBe(1);
    expect(d.risk.highest).toHaveLength(0);
  });

  it("shows a patient their next visits and where they were seen", async () => {
    const p = (await getAnalytics(world.patients[2], "30d")) as PatientAnalytics;
    expect(p.upcoming).toHaveLength(1);
    expect(p.visits).toBe(1);
    expect(p.clinicsVisited[0]).toMatchObject({ name: "Clinic A", visits: 1 });
  });

  it("refuses staff with no clinic", async () => {
    await expect(getAnalytics({ userId: world.adminA.userId, role: "admin" }, "7d")).rejects.toMatchObject({ status: 403 });
  });
});
