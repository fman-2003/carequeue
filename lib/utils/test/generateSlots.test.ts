import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  find: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/Appointment", () => ({ default: { find: mocks.find } }));

import { generateAllSlots, getAvailableSlots, getDaySummary, getFreeSlots, isBookableSlot } from "../generateSlots";
import { describeHours, scheduleProblem } from "../schedule";
import { slotTimes } from "../time";

// 2026-08-20 is a Thursday, 2026-08-22 a Saturday.
const clinic = { openingTime: "08:00", closingTime: "09:00", slotDurationMinutes: 30, workingDays: [1, 2, 3, 4, 5] };
const BEFORE = Date.parse("2026-08-19T00:00:00Z");

describe("generateAllSlots", () => {
  it("returns consecutive slots and excludes a trailing partial slot", () => {
    expect(
      generateAllSlots({
        openingTime: "08:00",
        closingTime: "09:10",
        slotDurationMinutes: 30,
      }),
    ).toEqual(["08:00 - 08:30", "08:30 - 09:00"]);
  });

  it("returns no slots when the operating window is shorter than a slot", () => {
    expect(
      generateAllSlots({
        openingTime: "08:00",
        closingTime: "08:15",
        slotDurationMinutes: 30,
      }),
    ).toEqual([]);
  });
});

describe("getFreeSlots", () => {
  beforeEach(() => {
    mocks.connectDB.mockResolvedValue(undefined);
    // One booking: doctor-1, Thursday 08:30.
    mocks.find.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { doctorId: "doctor-1", startsAt: slotTimes("2026-08-20", "08:30 - 09:00").startsAt },
        ]),
      }),
    });
  });

  it("reads every doctor and day in one query, counting pending and confirmed as taken", async () => {
    const free = await getFreeSlots({
      clinic,
      doctors: [{ id: "doctor-1" }, { id: "doctor-2" }],
      from: "2026-08-20",
      to: "2026-08-22",
      now: BEFORE,
    });

    expect(mocks.find).toHaveBeenCalledOnce();
    expect(mocks.find.mock.calls[0][0].status).toEqual({ $in: ["pending", "confirmed"] });
    expect(free["doctor-1"]["2026-08-20"]).toEqual(["08:00 - 08:30"]);
    expect(free["doctor-2"]["2026-08-20"]).toEqual(["08:00 - 08:30", "08:30 - 09:00"]);
    // Saturday is closed.
    expect(free["doctor-2"]["2026-08-22"]).toBeUndefined();
  });

  it("hides slots that start in the next 15 minutes or have passed", async () => {
    const at0750 = slotTimes("2026-08-20", "07:50 - 08:00").startsAt.getTime();
    const free = await getFreeSlots({ clinic, doctors: [{ id: "doctor-2" }], from: "2026-08-20", to: "2026-08-20", now: at0750 });
    expect(free["doctor-2"]["2026-08-20"]).toEqual(["08:30 - 09:00"]);
  });

  it("gives each doctor only the slots inside their own days and hours", async () => {
    // doctor-2 works Thursdays only, 08:30 to 09:00.
    const partTime = { workingDays: [4], startTime: "08:30", endTime: "09:00" };
    const free = await getFreeSlots({
      clinic,
      doctors: [{ id: "doctor-2", schedule: partTime }],
      from: "2026-08-19",
      to: "2026-08-20",
      now: BEFORE,
    });
    expect(free["doctor-2"]["2026-08-19"]).toBeUndefined(); // Wednesday: off
    expect(free["doctor-2"]["2026-08-20"]).toEqual(["08:30 - 09:00"]);
  });
});

describe("getDaySummary", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BEFORE);
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.find.mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }) });
  });
  afterEach(() => vi.useRealTimers());

  it("tells a day the doctor is off apart from a day the clinic is shut", async () => {
    const thursdaysOnly = { workingDays: [4], startTime: "08:00", endTime: "09:00" };
    const { days } = await getDaySummary({
      clinic,
      doctors: [{ id: "doctor-1", schedule: thursdaysOnly }],
      from: "2026-08-19",
      days: 4,
      now: BEFORE,
    });
    expect(days.map(({ date, open, off, free }) => [date, open, off, free])).toEqual([
      ["2026-08-19", true, true, 0], // Wednesday: clinic open, doctor off
      ["2026-08-20", true, false, 2],
      ["2026-08-21", true, true, 0],
      ["2026-08-22", false, false, 0], // Saturday: clinic shut
    ]);
  });

  it("counts a slot once when any of several doctors is free", async () => {
    const { days } = await getDaySummary({
      clinic,
      doctors: [{ id: "doctor-1" }, { id: "doctor-2", schedule: { workingDays: [4], startTime: "08:00", endTime: "08:30" } }],
      from: "2026-08-20",
      days: 1,
      now: BEFORE,
    });
    expect(days[0]).toMatchObject({ date: "2026-08-20", free: 2 });
  });
});

describe("getAvailableSlots", () => {
  afterEach(() => vi.useRealTimers());

  it("flags each slot of the day for the booking form", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BEFORE);
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.find.mockReturnValue({
      select: vi.fn().mockReturnValue({
        lean: vi.fn().mockResolvedValue([
          { doctorId: "doctor-1", startsAt: slotTimes("2026-08-20", "08:30 - 09:00").startsAt },
        ]),
      }),
    });

    await expect(getAvailableSlots({ clinic, doctors: [{ id: "doctor-1" }], date: "2026-08-20" })).resolves.toEqual([
      { timeSlot: "08:00 - 08:30", available: true },
      { timeSlot: "08:30 - 09:00", available: false },
    ]);
  });

  it("lists only the slots inside the doctor's hours", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(BEFORE);
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.find.mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue([]) }) });

    const lateStart = { workingDays: [1, 2, 3, 4, 5], startTime: "08:30", endTime: "09:00" };
    await expect(
      getAvailableSlots({ clinic, doctors: [{ id: "doctor-1", schedule: lateStart }], date: "2026-08-20" }),
    ).resolves.toEqual([{ timeSlot: "08:30 - 09:00", available: true }]);
  });
});

describe("isBookableSlot", () => {
  it("accepts a real future slot on a working day", () => {
    expect(isBookableSlot(clinic, "2026-08-20", "08:00 - 08:30", { now: BEFORE })).toBe(true);
  });

  it("refuses closed days, made-up times, the past and far-off dates", () => {
    expect(isBookableSlot(clinic, "2026-08-22", "08:00 - 08:30", { now: BEFORE })).toBe(false);
    expect(isBookableSlot(clinic, "2026-08-20", "08:10 - 08:40", { now: BEFORE })).toBe(false);
    expect(isBookableSlot(clinic, "2026-08-20", "08:00 - 08:30", { now: Date.parse("2026-08-21T00:00:00Z") })).toBe(false);
    expect(isBookableSlot(clinic, "2026-12-31", "08:00 - 08:30", { now: BEFORE })).toBe(false);
  });

  it("refuses a day the doctor is off and a time outside their hours", () => {
    const schedule = { workingDays: [1, 3], startTime: "08:30", endTime: "09:00" };
    // 2026-08-20 is a Thursday: the doctor is off.
    expect(isBookableSlot(clinic, "2026-08-20", "08:30 - 09:00", { now: BEFORE, schedule })).toBe(false);
    // 2026-08-19 is a Wednesday: only 08:30 is inside the hours.
    expect(isBookableSlot(clinic, "2026-08-19", "08:00 - 08:30", { now: BEFORE, schedule })).toBe(false);
    expect(isBookableSlot(clinic, "2026-08-19", "08:30 - 09:00", { now: BEFORE, schedule })).toBe(true);
  });
});

describe("doctor hours", () => {
  it("checks that hours sit on the clinic's grid and days", () => {
    expect(scheduleProblem(clinic, { workingDays: [1], startTime: "08:00", endTime: "09:00" })).toBeNull();
    expect(scheduleProblem(clinic, { workingDays: [6], startTime: "08:00", endTime: "09:00" })).toMatch(/days the clinic is open/);
    expect(scheduleProblem(clinic, { workingDays: [1], startTime: "08:10", endTime: "09:00" })).toMatch(/slot times/);
    expect(scheduleProblem(clinic, { workingDays: [1], startTime: "09:00", endTime: "08:30" })).toMatch(/after the start/);
    expect(scheduleProblem(clinic, { workingDays: [], startTime: "08:00", endTime: "09:00" })).toMatch(/at least one day/);
  });

  it("describes hours, falling back to the clinic's", () => {
    expect(describeHours(clinic)).toBe("Mon, Tue, Wed, Thu, Fri · 08:00 to 09:00");
    expect(describeHours(clinic, { workingDays: [0, 3, 1], startTime: "08:30", endTime: "09:00" })).toBe("Mon, Wed, Sun · 08:30 to 09:00");
  });
});
