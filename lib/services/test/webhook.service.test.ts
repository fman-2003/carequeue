import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  user: { findOne: vi.fn() },
  waitlist: { findOne: vi.fn(), findOneAndUpdate: vi.fn() },
  appointment: { findOne: vi.fn(), findByIdAndUpdate: vi.fn(), exists: vi.fn() },
  clinic: { findById: vi.fn() },
  sendWhatsAppMessage: vi.fn(),
  respondToWaitlist: vi.fn(),
  changeAppointmentStatus: vi.fn(),
  isPatientAtClinic: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));
vi.mock("@/lib/models/Waitlist", () => ({ default: mocks.waitlist }));
vi.mock("@/lib/models/Appointment", () => ({ default: mocks.appointment }));
vi.mock("@/lib/models/Clinic", () => ({ default: mocks.clinic }));
vi.mock("@/lib/notifications/whatsapp", () => ({ sendWhatsAppMessage: mocks.sendWhatsAppMessage }));
vi.mock("@/lib/notifications/templates", () => ({ notificationTemplates: { unknownCommand: vi.fn().mockReturnValue({ message: "help", buttons: [] }) } }));
vi.mock("@/lib/services/waitlist.service", () => ({ respondToWaitlist: mocks.respondToWaitlist }));
vi.mock("@/lib/services/appointment.service", () => ({ changeAppointmentStatus: mocks.changeAppointmentStatus }));
vi.mock("@/lib/auth/access", () => ({ isPatientAtClinic: mocks.isPatientAtClinic }));

// User.findOne(...).select(...).lean()
const userLookup = (value: unknown) => ({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(value) }) });
const ada = { _id: "patient-1", name: "Ada", phone: "08012345678", role: "patient" };

import { handleButtonPayload, handleIncomingWhatsApp } from "../webhook.service";

describe("webhook service", () => {
  beforeEach(() => {
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.sendWhatsAppMessage.mockResolvedValue(undefined);
  });

  it("replies to unknown senders without attempting a data update", async () => {
    mocks.user.findOne.mockReturnValue(userLookup(null));
    await handleIncomingWhatsApp({ phone: "08012345678", command: "CONFIRM" });
    expect(mocks.sendWhatsAppMessage).toHaveBeenCalledWith(expect.objectContaining({ to: "08012345678" }));
    expect(mocks.changeAppointmentStatus).not.toHaveBeenCalled();
  });

  it("confirms the nearest pending appointment through the shared status rules", async () => {
    mocks.user.findOne.mockReturnValue(userLookup(ada));
    mocks.appointment.findOne.mockReturnValue({
      sort: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue({ _id: "appointment-1" }) }) }),
    });
    mocks.changeAppointmentStatus.mockResolvedValue({});
    await handleIncomingWhatsApp({ phone: "08012345678", command: "CONFIRM" });
    expect(mocks.changeAppointmentStatus).toHaveBeenCalledWith("appointment-1", "confirmed", "system");
  });

  it("turns a refused change into a friendly reply", async () => {
    mocks.user.findOne.mockReturnValue(userLookup(ada));
    mocks.appointment.findOne.mockReturnValue({
      sort: vi.fn().mockReturnValue({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue({ _id: "appointment-1" }) }) }),
    });
    mocks.changeAppointmentStatus.mockRejectedValue(new Error("this appointment time has already passed."));
    await handleIncomingWhatsApp({ phone: "08012345678", command: "CONFIRM" });
    expect(mocks.sendWhatsAppMessage).toHaveBeenCalledWith(
      expect.objectContaining({ message: expect.stringContaining("already passed") }),
    );
  });

  it("lets a button cancel only the sender's own appointment", async () => {
    mocks.user.findOne.mockReturnValue(userLookup(ada));
    mocks.appointment.exists.mockResolvedValue(null);
    await handleButtonPayload({ phone: "08012345678", payload: "CANCEL:652f1a2b3c4d5e6f70819220" });
    expect(mocks.appointment.exists).toHaveBeenCalledWith({ _id: "652f1a2b3c4d5e6f70819220", patientId: "patient-1" });
    expect(mocks.changeAppointmentStatus).not.toHaveBeenCalled();
  });

  it("ignores malformed button payloads before looking up a user", async () => {
    await expect(handleButtonPayload({ phone: "08012345678", payload: "not-a-payload" })).resolves.toBeUndefined();
    expect(mocks.user.findOne).not.toHaveBeenCalled();
  });
});
