"use client";

/**
 * Client-side session helpers.
 *
 * The session is an httpOnly cookie that the browser sends on its own and
 * that JavaScript cannot read, so nothing here can reach the token. The
 * dashboard layout reads the session on the server and hands the display
 * fields to SessionProvider; the browser keeps no copy of its own.
 */

/** Where an older version kept a copy of the user's name and role. */
const OLD_HINT_KEY = "cq_session_hint";

/** Clears the session cookie on the server, then the browser's old copy. */
export async function logout(): Promise<void> {
  try {
    window.localStorage.removeItem(OLD_HINT_KEY);
  } catch {
    // Private browsing: there is nothing stored.
  }
  try {
    await fetch("/api/auth/logout", { method: "POST", credentials: "same-origin" });
  } catch {
    // Ignore transport failures: the caller redirects to /login either
    // way, and the cookie expires on its own.
  }
}
