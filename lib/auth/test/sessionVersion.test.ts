import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";

const mocks = vi.hoisted(() => ({
  connectDB: vi.fn(),
  user: { findById: vi.fn(), findByIdAndUpdate: vi.fn() },
}));

vi.mock("@/lib/db", () => ({ connectDB: mocks.connectDB }));
vi.mock("@/lib/models/User", () => ({ default: mocks.user }));

import { currentSessionVersion, endAllSessions } from "../sessionVersion";
import { authenticate } from "../middleware";
import { signToken } from "../jwt";

// The cache lives for the whole file, so each test uses its own user id.
const ids = ["652f1a2b3c4d5e6f70819201", "652f1a2b3c4d5e6f70819202", "652f1a2b3c4d5e6f70819203", "652f1a2b3c4d5e6f70819204"];
const row = (value: unknown) => ({ select: vi.fn().mockReturnValue({ lean: vi.fn().mockResolvedValue(value) }) });
const requestWith = (token: string) => new NextRequest("http://localhost/api/x", { headers: { cookie: `cq_session=${token}` } });

describe("session versions", () => {
  beforeEach(() => {
    mocks.connectDB.mockResolvedValue(undefined);
  });

  it("reads the version once, then serves it from the cache", async () => {
    mocks.user.findById.mockReturnValue(row({ sessionVersion: 2 }));
    expect(await currentSessionVersion(ids[0])).toBe(2);
    expect(await currentSessionVersion(ids[0])).toBe(2);
    expect(mocks.user.findById).toHaveBeenCalledTimes(1);
  });

  it("counts a user with no version yet as 0, and a missing user as null", async () => {
    mocks.user.findById.mockReturnValueOnce(row({})).mockReturnValueOnce(row(null));
    expect(await currentSessionVersion(ids[1])).toBe(0);
    expect(await currentSessionVersion("652f1a2b3c4d5e6f708192ff")).toBeNull();
    expect(await currentSessionVersion("not-an-id")).toBeNull();
  });

  it("ends every session: old tokens fail at once, new ones pass", async () => {
    const old = signToken({ userId: ids[2], email: "a@test", role: "patient", sv: 0 });
    mocks.user.findById.mockReturnValue(row({ sessionVersion: 0 }));
    expect((await authenticate(requestWith(old))).payload?.userId).toBe(ids[2]);

    mocks.user.findByIdAndUpdate.mockReturnValue(row({ sessionVersion: 1 }));
    expect(await endAllSessions(ids[2])).toBe(1);

    const rejected = await authenticate(requestWith(old));
    expect(rejected.error?.status).toBe(401);
    expect((await rejected.error?.json()).error).toMatch(/session has ended/);

    const fresh = signToken({ userId: ids[2], email: "a@test", role: "patient", sv: 1 });
    expect((await authenticate(requestWith(fresh))).payload?.sv).toBe(1);
  });

  it("accepts a token made before versions existed while the user is at 0", async () => {
    const legacy = signToken({ userId: ids[3], email: "a@test", role: "patient" } as never);
    mocks.user.findById.mockReturnValue(row({}));
    expect((await authenticate(requestWith(legacy))).payload?.sv).toBe(0);
  });

  it("answers 503, not a pass, when the database cannot be reached", async () => {
    const token = signToken({ userId: "652f1a2b3c4d5e6f70819299", email: "a@test", role: "patient", sv: 0 });
    mocks.connectDB.mockRejectedValue(new Error("down"));
    vi.spyOn(console, "error").mockImplementation(() => undefined);
    const result = await authenticate(requestWith(token));
    expect(result.payload).toBeNull();
    expect(result.error?.status).toBe(503);
  });
});
