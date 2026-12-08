import { after } from "next/server";

/**
 * Runs a task after the response is sent, so slow work (WhatsApp
 * messages, waitlist offers) never makes the user wait.
 *
 * Next's `after()` only works inside a request. Scripts and tests call
 * the same services outside one, so there the task just runs now.
 * Errors are logged, never thrown: the main action already succeeded.
 */
export function runInBackground(label: string, task: () => Promise<unknown>) {
  const safeTask = () => task().catch((err) => console.error(`[${label}]`, err));
  try {
    after(safeTask);
  } catch {
    void safeTask();
  }
}
