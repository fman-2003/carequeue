import crypto from "crypto";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  user: { findOne: vi.fn(), updateOne: vi.fn(), findOneAndUpdate: vi.fn() },
  endAllSessions: vi.fn(),
  sendEmail: vi.fn(),
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));
vi.mock("@/lib/auth/sessionVersion", () => ({ endAllSessions: mocks.endAllSessions }));
vi.mock("@/lib/notifications/email", () => ({ sendEmail: mocks.sendEmail }));

import { requestPasswordReset, resetPassword } from "../passwordReset.service";
import { RESET_LINK_INVALID } from "@/lib/validations/auth.schema";

const sha256 = (text: string) => crypto.createHash("sha256").update(text).digest("hex");
const ada = { _id: "user-1", name: "Ada Obi", email: "ada@test.com" };

describe("password reset service", () => {
  beforeEach(() => {
    vi.stubEnv("NEXT_PUBLIC_APP_URL", "https://carequeue.test/");
    mocks.connectDB.mockResolvedValue(undefined);
    mocks.sendEmail.mockResolvedValue(true);
  });

  describe("requestPasswordReset", () => {
    const found = (value: unknown) => ({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(value) }) });

    it("does nothing for an email with no account", async () => {
      mocks.user.findOne.mockReturnValue(found(null));
      await requestPasswordReset("nobody@test.com");
      expect(mocks.user.updateOne).not.toHaveBeenCalled();
      expect(mocks.sendEmail).not.toHaveBeenCalled();
    });

    it("stores only the token's hash, with a 30 minute expiry, and emails the link", async () => {
      mocks.user.findOne.mockReturnValue(found(ada));
      const before = Date.now();
      await requestPasswordReset("ada@test.com");

      const email = mocks.sendEmail.mock.calls[0][0];
      expect(email.to).toBe("ada@test.com");
      const token = email.text.match(/https:\/\/carequeue\.test\/reset-password#token=([\w-]+)/)?.[1];
      expect(token).toHaveLength(43);
      expect(email.html).toContain(token);

      const { $set } = mocks.user.updateOne.mock.calls[0][1];
      expect($set.passwordResetHash).toBe(sha256(token!));
      expect($set.passwordResetHash).not.toContain(token);
      const minutes = ($set.passwordResetExpires.getTime() - before) / 60_000;
      expect(minutes).toBeGreaterThanOrEqual(29.9);
      expect(minutes).toBeLessThanOrEqual(30.1);
    });

    it("escapes the name in the email's HTML", async () => {
      mocks.user.findOne.mockReturnValue(found({ ...ada, name: "<img src=x>" }));
      await requestPasswordReset("ada@test.com");
      expect(mocks.sendEmail.mock.calls[0][0].html).not.toContain("<img");
    });

    it("refuses to build a link without the configured site address", async () => {
      vi.stubEnv("NEXT_PUBLIC_APP_URL", "");
      await expect(requestPasswordReset("ada@test.com")).rejects.toThrow(/NEXT_PUBLIC_APP_URL/);
      expect(mocks.user.findOne).not.toHaveBeenCalled();
    });
  });

  describe("resetPassword", () => {
    const claim = (value: unknown) => ({ select: vi.fn().mockResolvedValue(value) });

    it("claims the link by its hash, only while it has not expired", async () => {
      mocks.user.findOneAndUpdate.mockReturnValue(claim(null));
      await expect(resetPassword("a".repeat(43), "newpass123")).rejects.toThrow(RESET_LINK_INVALID);

      const [filter, update] = mocks.user.findOneAndUpdate.mock.calls[0];
      expect(filter.passwordResetHash).toBe(sha256("a".repeat(43)));
      expect(filter.passwordResetExpires.$gt).toBeInstanceOf(Date);
      // The same step removes the link, so it works once.
      expect(update.$unset).toEqual({ passwordResetHash: 1, passwordResetExpires: 1 });
    });

    it("saves the new password and signs out every device", async () => {
      const doc = { ...ada, password: "old-hash", save: vi.fn().mockResolvedValue(undefined) };
      mocks.user.findOneAndUpdate.mockReturnValue(claim(doc));

      expect(await resetPassword("b".repeat(43), "newpass123")).toEqual({ email: ada.email, name: ada.name });
      expect(doc.password).toBe("newpass123"); // the model's pre-save hook hashes it
      expect(doc.save).toHaveBeenCalled();
      expect(mocks.endAllSessions).toHaveBeenCalledWith("user-1");
    });
  });
});
