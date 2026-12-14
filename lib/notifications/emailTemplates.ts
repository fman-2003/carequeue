import type { Email } from "@/lib/notifications/email";

/*
 * The account emails. Each has an HTML part and a plain-text part (some
 * mail apps show only text). Styles are inline because most mail apps
 * drop <style> blocks. The name comes from the user, so it is escaped.
 */

const INK = "#333231";
const MUTED = "#625f5b";
const ACTION = "#5c6b54";

function escapeHtml(text: string) {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/** The first name only, as the greeting. */
function firstName(name: string) {
  return name.trim().split(/\s+/)[0] || "there";
}

function layout(
  paragraphs: string[],
  button?: { label: string; href: string },
) {
  const p = (text: string) =>
    `<p style="margin:0 0 16px;font-size:15px;line-height:1.6;color:${INK}">${text}</p>`;
  const action = button
    ? `<p style="margin:24px 0"><a href="${escapeHtml(button.href)}" style="display:inline-block;background:${ACTION};color:#ffffff;text-decoration:none;font-size:15px;font-weight:600;padding:12px 22px;border-radius:10px">${button.label}</a></p>`
    : "";
  return `<!doctype html><html><body style="margin:0;padding:32px 16px;background:#eeecea;font-family:Arial,Helvetica,sans-serif">
<div style="max-width:480px;margin:0 auto;background:#ffffff;border-radius:16px;padding:32px">
<p style="margin:0 0 24px;font-size:17px;font-weight:700;color:${ACTION}">CareQueue</p>
${paragraphs.slice(0, 1).map(p).join("")}${action}${paragraphs.slice(1).map(p).join("")}
</div>
<p style="max-width:480px;margin:16px auto 0;font-size:12px;color:${MUTED};text-align:center">You got this email because of a request on your CareQueue account.</p>
</body></html>`;
}

export function resetPasswordEmail(
  to: string,
  name: string,
  link: string,
  minutes: number,
): Email {
  const hi = `Hi ${firstName(name)},`;
  const ask = `We got a request to reset your CareQueue password. The link works once, for the next ${minutes} minutes.`;
  const ignore =
    "If you did not ask for this, you can ignore this email. Your password stays the same.";
  return {
    to,
    subject: "Reset your CareQueue password",
    html: layout(
      [
        `${escapeHtml(hi)}<br>${ask}`,
        `<span style="color:${MUTED}">${ignore}</span>`,
      ],
      { label: "Reset password", href: link },
    ),
    text: `${hi}\n\n${ask}\n\n${link}\n\n${ignore}\n`,
  };
}

export function passwordChangedEmail(to: string, name: string): Email {
  const hi = `Hi ${firstName(name)},`;
  const done =
    "Your CareQueue password was just changed, and your account was signed out on every other device.";
  const help =
    "If this was not you, reset your password now from the sign-in page and contact your clinic.";
  return {
    to,
    subject: "Your CareQueue password was changed",
    html: layout([`${escapeHtml(hi)}<br>${done}`, help]),
    text: `${hi}\n\n${done}\n\n${help}\n`,
  };
}
