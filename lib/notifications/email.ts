import "server-only";

/*
 * Sends email through Resend's REST API (https://resend.com/docs/api-reference/emails/send-email).
 * A plain fetch is enough for one endpoint, so there is no SDK to install.
 *
 * Needs RESEND_API_KEY and EMAIL_FROM. Resend only sends from a domain
 * you have verified with them; before that, it only delivers to the
 * address of your own Resend account.
 */

const API_URL = "https://api.resend.com/emails";

export type Email = {
  to: string;
  subject: string;
  html: string;
  text: string;
};

/** Sends one email. Returns false (and logs why) when it was not sent. */
export async function sendEmail(email: Email): Promise<boolean> {
  if (process.env.NOTIFICATIONS_DISABLED === "1") return false;

  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.EMAIL_FROM;
  if (!apiKey || !from) {
    console.error("[email] RESEND_API_KEY or EMAIL_FROM is not set; email not sent");
    return false;
  }

  try {
    const res = await fetch(API_URL, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
        // Resend rejects requests that have no User-Agent.
        "User-Agent": "CareQueue/1.0",
      },
      body: JSON.stringify({ from, to: email.to, subject: email.subject, html: email.html, text: email.text }),
      // Never let a slow email provider hold the server for long.
      signal: AbortSignal.timeout(10_000),
    });
    if (!res.ok) {
      // Log the status only: the body can echo the recipient's address.
      console.error(`[email] Resend refused the email (HTTP ${res.status})`);
      return false;
    }
    return true;
  } catch (err) {
    console.error("[email] could not reach Resend:", err instanceof Error ? err.name : err);
    return false;
  }
}
