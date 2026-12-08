import mongoose from "mongoose";
import { connectDB } from "@/lib/db";
import User from "@/lib/models/User";

/*
 * Session versions: how a password reset signs out every device.
 *
 * A session token is a signed JWT, which stays valid until it expires.
 * To end sessions early, each user has a `sessionVersion` number and
 * every token carries the number it was made with. Raising the number
 * makes all older tokens fail the check below.
 *
 * The check needs the database, so the number is cached in this server's
 * memory for a minute. Another server instance can therefore accept an
 * old token for up to a minute after a reset.
 */

const TTL_MS = 60_000;
/** A simple size cap, so the cache cannot grow without limit. */
const MAX_ENTRIES = 5_000;
const cache = new Map<string, { version: number; until: number }>();

function remember(userId: string, version: number) {
  if (cache.size >= MAX_ENTRIES) cache.clear();
  cache.set(userId, { version, until: Date.now() + TTL_MS });
}

/** The user's current session version, or null when the account no longer exists. */
export async function currentSessionVersion(userId: string): Promise<number | null> {
  const hit = cache.get(userId);
  if (hit && hit.until > Date.now()) return hit.version;
  if (!mongoose.Types.ObjectId.isValid(userId)) return null;

  await connectDB();
  const user = await User.findById(userId).select("sessionVersion").lean<{ sessionVersion?: number }>();
  if (!user) {
    cache.delete(userId);
    return null;
  }
  const version = user.sessionVersion ?? 0;
  remember(userId, version);
  return version;
}

/**
 * Ends every session of this user and returns the new version, which the
 * caller puts in any new token it issues.
 */
export async function endAllSessions(userId: string): Promise<number> {
  await connectDB();
  const user = await User.findByIdAndUpdate(userId, { $inc: { sessionVersion: 1 } }, { returnDocument: "after" })
    .select("sessionVersion")
    .lean<{ sessionVersion: number }>();
  if (!user) throw new Error("User not found");
  remember(userId, user.sessionVersion);
  return user.sessionVersion;
}
