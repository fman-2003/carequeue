import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  user: { findOne: vi.fn(), create: vi.fn(), exists: vi.fn() },
  clinic: { findOne: vi.fn(), findByIdAndUpdate: vi.fn(), exists: vi.fn() },
  inviteCode: { findOneAndUpdate: vi.fn(), updateOne: vi.fn() },
  signToken: vi.fn(),
  signMfaToken: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));
vi.mock("@/lib/models/Clinic", () => ({ default: mocks.clinic }));
vi.mock("@/lib/models/InviteCode", () => ({ default: mocks.inviteCode }));
vi.mock("@/lib/auth/jwt", () => ({ signToken: mocks.signToken, signMfaToken: mocks.signMfaToken }));

import { loginUser, signupUser } from "../auth.service";

const patientInput = { name: "Ada", email: "ada@test.com", password: "secretpass1", role: "patient" as const, preferredLanguage: "en" as const };
const doctorInput = { ...patientInput, role: "doctor" as const, inviteCode: "CQ-ABC123" };
const claimResult = (value: unknown) => ({ lean: vi.fn().mockResolvedValue(value) });

describe("auth service", () => {
  beforeEach(() => {
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.signToken.mockReturnValue("signed-token");
    mocks.signMfaToken.mockReturnValue("mfa-token");
  });

  describe("signupUser", () => {
    it("rejects an existing email without creating a user", async () => {
      // The pre-flight findOne was removed: it raced with concurrent
      // signups. Uniqueness is now enforced by the unique index, whose
      // duplicate-key error is translated to a user-facing 409.
      const duplicate = Object.assign(new Error("E11000 duplicate key"), { code: 11000 });
      mocks.user.create.mockRejectedValue(duplicate);

      await expect(signupUser(patientInput)).rejects.toThrow(
        "Email or phone number already in use",
      );
    });

    it("creates a patient and returns a signed, safe user response", async () => {
      mocks.user.findOne.mockResolvedValue(null);
      mocks.user.create.mockResolvedValue({ _id: "user-1", name: "Ada", email: "ada@test.com", role: "patient" });

      await expect(signupUser(patientInput)).resolves.toEqual({
        token: "signed-token",
        user: { id: "user-1", name: "Ada", email: "ada@test.com", role: "patient", clinicId: null },
      });
      // Fields are listed explicitly rather than spread, so nothing in the
      // request body can reach the model.
      expect(mocks.user.create).toHaveBeenCalledWith(expect.objectContaining({ clinicId: null, role: "patient" }));
    });
  });

  describe("phone already on another account", () => {
    it("refuses a number saved in the old 080 form, before using an invite code", async () => {
      mocks.user.exists.mockResolvedValue({ _id: "other" });

      await expect(signupUser({ ...doctorInput, phone: "+2348031234567" })).rejects.toThrow(
        "Email or phone number already in use",
      );
      // Both saved forms are looked up, not just the exact string.
      expect(mocks.user.exists).toHaveBeenCalledWith({
        phone: { $in: expect.arrayContaining(["+2348031234567", "08031234567"]) },
      });
      expect(mocks.inviteCode.findOneAndUpdate).not.toHaveBeenCalled();
      expect(mocks.user.create).not.toHaveBeenCalled();
    });
  });

  describe("doctor signup with an invite code", () => {
    it("claims the code in one conditional update and joins its clinic", async () => {
      mocks.inviteCode.findOneAndUpdate.mockReturnValue(claimResult({ clinicId: "clinic-1", expiresAt: new Date() }));
      mocks.clinic.exists.mockResolvedValue({ _id: "clinic-1" });
      mocks.user.create.mockImplementation(async (doc) => ({ ...doc, _id: { toString: () => "doctor-1" }, clinicId: { toString: () => "clinic-1" } }));

      // A doctor gets the code step (set up an app), never a session yet.
      await expect(signupUser(doctorInput)).resolves.toEqual({ mfa: "setup", mfaToken: "mfa-token" });
      expect(mocks.signToken).not.toHaveBeenCalled();
      expect(mocks.user.create.mock.calls[0][0]).toMatchObject({ clinicId: "clinic-1" });
      // Only an unused, unexpired code matches.
      expect(mocks.inviteCode.findOneAndUpdate.mock.calls[0][0]).toMatchObject({ code: "CQ-ABC123", usedBy: null });
    });

    it("refuses a used or unknown code with one shared message", async () => {
      mocks.inviteCode.findOneAndUpdate.mockReturnValue(claimResult(null));
      await expect(signupUser(doctorInput)).rejects.toThrow("Invalid or already used invite code");
      expect(mocks.user.create).not.toHaveBeenCalled();
    });

    it("gives the code back if the account cannot be created", async () => {
      mocks.inviteCode.findOneAndUpdate.mockReturnValue(claimResult({ clinicId: "clinic-1", expiresAt: new Date() }));
      mocks.clinic.exists.mockResolvedValue({ _id: "clinic-1" });
      mocks.inviteCode.updateOne.mockResolvedValue({});
      mocks.user.create.mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));

      await expect(signupUser(doctorInput)).rejects.toThrow("already in use");
      expect(mocks.inviteCode.updateOne).toHaveBeenCalledWith(
        expect.objectContaining({ code: "CQ-ABC123" }),
        expect.objectContaining({ $set: expect.objectContaining({ usedBy: null }) }),
      );
    });

    it("refuses a doctor with no code", async () => {
      await expect(signupUser({ ...doctorInput, inviteCode: undefined })).rejects.toThrow("invite code");
    });
  });

  describe("loginUser", () => {
    it("rejects unknown credentials", async () => {
      mocks.user.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue(null) });
      await expect(loginUser({ email: "ada@test.com", password: "secretpass1" })).rejects.toThrow("Invalid email or password");
    });

    it("returns a token only after awaiting password comparison", async () => {
      mocks.user.findOne.mockReturnValue({ select: vi.fn().mockResolvedValue({ _id: "user-1", name: "Ada", email: "ada@test.com", role: "patient", comparePassword: vi.fn().mockResolvedValue(true) }) });
      await expect(loginUser({ email: "ada@test.com", password: "secretpass1" })).resolves.toMatchObject({ token: "signed-token", user: { id: "user-1" } });
    });

    it("sends a doctor or admin to the code step, never straight to a session", async () => {
      const staff = (role: string, mfaEnabledAt: Date | null) => ({
        select: vi.fn().mockResolvedValue({ _id: "user-2", email: "doc@test.com", role, sessionVersion: 3, mfaEnabledAt, comparePassword: vi.fn().mockResolvedValue(true) }),
      });
      mocks.user.findOne.mockReturnValueOnce(staff("doctor", null)).mockReturnValueOnce(staff("admin", new Date()));
      await expect(loginUser({ email: "doc@test.com", password: "secretpass1" })).resolves.toEqual({ mfa: "setup", mfaToken: "mfa-token" });
      await expect(loginUser({ email: "doc@test.com", password: "secretpass1" })).resolves.toEqual({ mfa: "verify", mfaToken: "mfa-token" });
      expect(mocks.signMfaToken).toHaveBeenCalledWith({ userId: "user-2", sv: 3 });
      expect(mocks.signToken).not.toHaveBeenCalled();
    });
  });
});
