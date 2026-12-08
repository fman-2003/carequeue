"use client";

import { createContext, useContext } from "react";
import type { SessionUser } from "@/lib/auth/types";

/**
 * The signed-in user, read by the dashboard layout on the server and handed
 * down here, so pages never wait for a /api/auth/session call or read a
 * localStorage copy. After a change to the user (photo, clinic), call
 * router.refresh(): the layout runs again and this value updates.
 *
 * Display only. Every API route checks the session cookie itself.
 */
const SessionContext = createContext<SessionUser | null>(null);

export function SessionProvider({ user, children }: { user: SessionUser; children: React.ReactNode }) {
  return <SessionContext value={user}>{children}</SessionContext>;
}

export function useSession(): SessionUser {
  const user = useContext(SessionContext);
  if (!user) throw new Error("useSession() is only available inside the dashboard");
  return user;
}
