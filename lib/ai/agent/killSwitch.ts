import "server-only";

import { connectDB } from "@/lib/db";
import Setting from "@/lib/models/Setting";

export const TUNJI_SETTING = "tunji";
/** How long one server keeps the answer before reading it again. */
const CACHE_MS = 30_000;

let cached: { enabled: boolean; at: number } | null = null;

/**
 * The kill switch. Tunji is on when there is no "tunji" setting, or it
 * says `enabled: true`. Any other value (written by hand, say) means off. Read at most every 30 seconds per server, so turning
 * it off takes effect everywhere within half a minute, with no redeploy.
 * If the database cannot be read, Tunji stays off (fail closed).
 */
export async function isTunjiEnabled(now = Date.now()): Promise<boolean> {
  if (cached && now - cached.at < CACHE_MS) return cached.enabled;
  try {
    await connectDB();
    const setting = await Setting.findById(TUNJI_SETTING).select("enabled").lean<{ enabled: unknown }>();
    cached = { enabled: !setting || setting.enabled === true, at: now };
  } catch (err) {
    console.error("[tunji] kill switch read failed", err instanceof Error ? err.name : "unknown");
    return false;
  }
  return cached.enabled;
}

/** For tests and the switch script: forget the cached answer. */
export function resetKillSwitchCache() {
  cached = null;
}
