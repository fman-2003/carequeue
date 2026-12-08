import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  clinic: { findOne: vi.fn(), create: vi.fn(), findById: vi.fn(), findOneAndUpdate: vi.fn() },
  user: { updateOne: vi.fn() },
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/Clinic", () => ({ default: mocks.clinic }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));

import { createClinic, getClinic, updateClinic } from "../clinic.service";

const clinicInput = {
  name: "Care Clinic",
  address: "12 Health Street",
  phone: "08012345678",
  email: "hello@care.test",
  state: "Lagos",
  lga: "Ikeja",
};

describe("clinic service", () => {
  beforeEach(() => mocks.connectDB.mockResolvedValue(undefined));

  // The race between two requests is covered against a real database in
  // tests/integration/clinic-transfer.test.ts.
  describe("createClinic", () => {
    it("refuses an admin who already has a clinic, before writing one", async () => {
      mocks.user.updateOne.mockResolvedValue({ modifiedCount: 0 });

      await expect(createClinic(clinicInput, "admin-1")).rejects.toThrow("already linked to a clinic");
      expect(mocks.clinic.create).not.toHaveBeenCalled();
    });

    it("gives back the admin's claim when the email is taken", async () => {
      mocks.user.updateOne.mockResolvedValue({ modifiedCount: 1 });
      mocks.clinic.create.mockRejectedValue(Object.assign(new Error("dup"), { code: 11000 }));

      await expect(createClinic(clinicInput, "admin-1")).rejects.toThrow("A clinic with this email already exists");
      // Second call: the claim is undone, so the admin can try again.
      expect(mocks.user.updateOne).toHaveBeenLastCalledWith(
        expect.objectContaining({ _id: "admin-1" }),
        { $set: { clinicId: null } },
      );
    });

    it("creates the clinic with the id it claimed for the admin", async () => {
      mocks.user.updateOne.mockResolvedValue({ modifiedCount: 1 });
      mocks.clinic.create.mockImplementation(async (doc) => doc);

      const created = await createClinic(clinicInput, "admin-1");
      const claimedId = mocks.user.updateOne.mock.calls[0][1].$set.clinicId;
      expect(created).toMatchObject({ ...clinicInput, adminId: "admin-1", _id: claimedId });
    });
  });

  describe("getClinic", () => {
    it("rejects a missing clinic", async () => {
      mocks.clinic.findById.mockReturnValue({ lean: vi.fn().mockResolvedValue(null) });
      await expect(getClinic("missing")).rejects.toThrow("Clinic not found");
    });
  });

  describe("updateClinic", () => {
    it("scopes updates to the owning admin", async () => {
      mocks.clinic.findOneAndUpdate.mockResolvedValue(null);

      await expect(updateClinic("clinic-1", "wrong-admin", { name: "Changed" })).rejects.toThrow(
        "Clinic not found or you do not have permission",
      );
      expect(mocks.clinic.findOneAndUpdate).toHaveBeenCalledWith(
        { _id: "clinic-1", adminId: "wrong-admin" },
        { $set: { name: "Changed" } },
        { returnDocument: "after" },
      );
    });
  });
});
