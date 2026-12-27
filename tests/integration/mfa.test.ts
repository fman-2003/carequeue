import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import jwt from "jsonwebtoken";
import mongoose from "mongoose";
import User from "@/lib/models/User";
import { verifyToken } from "@/lib/auth/jwt";
import { endAllSessions } from "@/lib/auth/sessionVersion";
import { codeAt, stepAt } from "@/lib/security/totp";
import { loginUser } from "@/lib/services/auth.service";
import { checkCode, confirmSetup, finishSignIn, mfaStatus, replaceBackupCodes, resetMfa, startSetup } from "@/lib/services/mfa.service";
import { PASSWORD, seedTwoClinics } from "./fixtures";

/*
 * Two-step sign-in for doctors and admins, against a real database. The
 * clock (Date only) is fixed so codes do not move to a new 30-second step
 * in the middle of a test.
 */

type World = Awaited<ReturnType<typeof seedTwoClinics>>;
let world: World;
let now = 1_900_000_000_000;
const codeFor = (secret: string, offset = 0) => codeAt(secret.replace(/ /g, ""), stepAt(now) + offset);
const raw = (id: string) => User.collection.findOne({ _id: new mongoose.Types.ObjectId(id) });
const emailOf = async (id: string) => (await raw(id))!.email as string;

/** Sets up the app for a user and returns its secret and backup codes. */
async function turnOn(id: string) {
  const { secret } = await startSetup(id, { firstTime: true });
  const codes = await confirmSetup(id, codeFor(secret), { firstTime: true });
  return { secret, codes };
}

beforeAll(async () => {
  world = await seedTwoClinics();
});
beforeEach(() => {
  vi.useFakeTimers({ toFake: ["Date"] });
  vi.setSystemTime(now);
});
afterEach(() => vi.useRealTimers());

describe("two-step sign-in", () => {
  it("sets up the app with a QR code, stores the secret encrypted and the backup codes hashed", async () => {
    const id = world.doctorA1.userId;
    await expect(loginUser({ email: await emailOf(id), password: PASSWORD })).resolves.toMatchObject({ mfa: "setup" });

    const setup = await startSetup(id, { firstTime: true });
    expect(setup.qr).toMatch(/^data:image\/png;base64,/);
    expect((await raw(id))?.mfaPendingSecret).toMatch(/^enc:v1:/);

    await expect(confirmSetup(id, "000000", { firstTime: true })).rejects.toMatchObject({ status: 401 });
    const codes = await confirmSetup(id, codeFor(setup.secret), { firstTime: true });
    expect(new Set(codes).size).toBe(10);
    for (const code of codes) expect(code).toMatch(/^[A-HJ-NP-Z2-9]{4}-[A-HJ-NP-Z2-9]{4}$/);

    const stored = await raw(id);
    expect(stored?.mfaSecret).toMatch(/^enc:v1:/);
    expect(stored?.mfaPendingSecret).toBeNull();
    expect(JSON.stringify(stored)).not.toContain(setup.secret.replace(/ /g, ""));
    expect(stored?.mfaBackupCodes).toHaveLength(10);
    for (const hash of stored!.mfaBackupCodes) expect(hash).toMatch(/^[0-9a-f]{64}$/);
    expect(JSON.stringify(stored)).not.toContain(codes[0]);

    // Once it is on, a password alone can never add another phone.
    await expect(startSetup(id, { firstTime: true })).rejects.toMatchObject({ status: 409 });
    await expect(confirmSetup(id, codeFor(setup.secret), { firstTime: true })).rejects.toMatchObject({ status: 409 });
    await expect(loginUser({ email: await emailOf(id), password: PASSWORD })).resolves.toMatchObject({ mfa: "verify" });
    // Nothing secret leaves the server in a user's JSON.
    const json = JSON.stringify((await User.findById(id).select("+mfaSecret +mfaBackupCodes"))!.toJSON());
    expect(json).not.toMatch(/mfaSecret|mfaBackupCodes/);
  });

  it("accepts each code once, even with two requests at the same moment", async () => {
    const id = world.doctorA2.userId;
    const { secret } = await turnOn(id);
    // The code used to turn it on cannot be used again.
    await expect(checkCode(id, codeFor(secret))).rejects.toMatchObject({ status: 401 });
    // The next code (a phone clock 30 seconds ahead) works, once.
    await expect(checkCode(id, codeFor(secret, 1))).resolves.toEqual({ usedBackup: false, backupCodesLeft: 10 });
    await expect(checkCode(id, codeFor(secret, 1))).rejects.toMatchObject({ status: 401 });

    now += 60_000;
    vi.setSystemTime(now);
    const fresh = codeFor(secret);
    const results = await Promise.allSettled([checkCode(id, fresh), checkCode(id, fresh)]);
    expect(results.filter((r) => r.status === "fulfilled")).toHaveLength(1);
  });

  it("accepts each backup code once, typed in any case or spacing", async () => {
    const id = world.adminA.userId;
    const { codes } = await turnOn(id);
    await expect(checkCode(id, codes[0].toLowerCase())).resolves.toEqual({ usedBackup: true, backupCodesLeft: 9 });
    await expect(checkCode(id, codes[0])).rejects.toMatchObject({ status: 401 });
    await expect(checkCode(id, ` ${codes[1].replace("-", " ")} `)).resolves.toMatchObject({ usedBackup: true });
    await expect(mfaStatus(id)).resolves.toMatchObject({ backupCodesLeft: 8 });

    // New backup codes replace every old one.
    const fresh = await replaceBackupCodes(id);
    await expect(checkCode(id, codes[2])).rejects.toMatchObject({ status: 401 });
    await expect(checkCode(id, fresh[0])).resolves.toMatchObject({ backupCodesLeft: 9 });
  });

  it("locks the step for 15 minutes after 5 wrong codes, even for a right one", async () => {
    const id = world.adminB.userId;
    const { secret } = await turnOn(id);
    for (let i = 0; i < 5; i++) await expect(checkCode(id, "000000")).rejects.toMatchObject({ status: 401 });
    now += 30_000;
    vi.setSystemTime(now);
    await expect(checkCode(id, codeFor(secret))).rejects.toMatchObject({ status: 429, message: expect.stringContaining("15 minutes") });

    now += 15 * 60_000;
    vi.setSystemTime(now);
    await expect(checkCode(id, codeFor(secret))).resolves.toMatchObject({ usedBackup: false });
  });

  it("gives an 8-hour two-step session only while the session version still matches", async () => {
    const id = world.doctorB1.userId;
    await turnOn(id);
    const sv = (await raw(id))?.sessionVersion ?? 0;
    const token = await finishSignIn(id, sv);
    expect(verifyToken(token)).toMatchObject({ userId: id, role: "doctor", mfa: true, clinicId: world.doctorB1.clinicId });
    const { iat, exp } = jwt.decode(token) as { iat: number; exp: number };
    expect(exp - iat).toBe(8 * 60 * 60);

    // A password reset between the password and the code cancels the sign-in.
    await endAllSessions(id);
    await expect(finishSignIn(id, sv)).rejects.toMatchObject({ status: 401 });
  });

  it("a reset turns it off and signs the user out, and the next sign-in sets up again", async () => {
    const id = world.doctorB1.userId;
    const before = (await raw(id))?.sessionVersion ?? 0;
    await resetMfa(id);
    const after = await raw(id);
    expect(after).toMatchObject({ mfaSecret: null, mfaEnabledAt: null, mfaBackupCodes: [] });
    expect(after?.sessionVersion).toBe(before + 1);
    await expect(loginUser({ email: await emailOf(id), password: PASSWORD })).resolves.toMatchObject({ mfa: "setup" });
    await expect(startSetup(id, { firstTime: true })).resolves.toMatchObject({ qr: expect.any(String) });
  });
});
