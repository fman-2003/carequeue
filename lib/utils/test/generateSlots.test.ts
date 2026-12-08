import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  find: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/Appointment", () => ({ default: { find: mocks.find } }));

import { generateAllSlots, getAvailableSlots, getFreeSlots, isBookableSlot } from "../generateSlots";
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
    const free = await getFreeSlots({ clinic, doctorIds: ["doctor-1", "doctor-2"], from: "2026-08-20", to: "2026-08-22", now: BEFORE });

    expect(mocks.find).toHaveBeenCalledOnce();
    expect(mocks.find.mock.calls[0][0].status).toEqual({ $in: ["pending", "confirmed"] });
    expect(free["doctor-1"]["2026-08-20"]).toEqual(["08:00 - 08:30"]);
    expect(free["doctor-2"]["2026-08-20"]).toEqual(["08:00 - 08:30", "08:30 - 09:00"]);
    // Saturday is closed.
    expect(free["doctor-2"]["2026-08-22"]).toBeUndefined();
  });

  it("hides slots that start in the next 15 minutes or have passed", async () => {
    const at0750 = slotTimes("2026-08-20", "07:50 - 08:00").startsAt.getTime();
    const free = await getFreeSlots({ clinic, doctorIds: ["doctor-2"], from: "2026-08-20", to: "2026-08-20", now: at0750 });
    expect(free["doctor-2"]["2026-08-20"]).toEqual(["08:30 - 09:00"]);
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

    await expect(getAvailableSlots({ clinic, doctorId: "doctor-1", date: "2026-08-20" })).resolves.toEqual([
      { timeSlot: "08:00 - 08:30", available: true },
      { timeSlot: "08:30 - 09:00", available: false },
    ]);
  });
});

describe("isBookableSlot", () => {
  it("accepts a real future slot on a working day", () => {
    expect(isBookableSlot(clinic, "2026-08-20", "08:00 - 08:30", BEFORE)).toBe(true);
  });

  it("refuses closed days, made-up times, the past and far-off dates", () => {
    expect(isBookableSlot(clinic, "2026-08-22", "08:00 - 08:30", BEFORE)).toBe(false);
    expect(isBookableSlot(clinic, "2026-08-20", "08:10 - 08:40", BEFORE)).toBe(false);
    expect(isBookableSlot(clinic, "2026-08-20", "08:00 - 08:30", Date.parse("2026-08-21T00:00:00Z"))).toBe(false);
    expect(isBookableSlot(clinic, "2026-12-31", "08:00 - 08:30", BEFORE)).toBe(false);
  });
});
