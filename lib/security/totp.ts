import crypto from "node:crypto";

/**
 * One-time codes for authenticator apps (Google Authenticator, Microsoft
 * Authenticator and the like), as in RFC 6238 ("TOTP").
 *
 * The app and the server share a secret. Every 30 seconds both take the
 * time step (seconds since 1970 / 30), mix it with the secret using
 * HMAC-SHA1, and turn the result into a 6-digit number. The same secret
 * and the same time give the same code, so the server can check what the
 * app shows without any message being sent.
 */

export const STEP_SECONDS = 30;
const DIGITS = 6;
const BASE32 = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";

/** Base32 is how authenticator apps take a secret (A-Z and 2-7). */
export function base32Encode(bytes: Buffer): string {
  let bits = 0;
  let value = 0;
  let out = "";
  for (const byte of bytes) {
    value = (value << 8) | byte;
    bits += 8;
    while (bits >= 5) {
      out += BASE32[(value >>> (bits - 5)) & 31];
      bits -= 5;
    }
  }
  if (bits > 0) out += BASE32[(value << (5 - bits)) & 31];
  return out;
}

export function base32Decode(text: string): Buffer {
  const clean = text.toUpperCase().replace(/[\s=-]/g, "");
  let bits = 0;
  let value = 0;
  const out: number[] = [];
  for (const char of clean) {
    const index = BASE32.indexOf(char);
    if (index < 0) throw new Error("Not a base32 secret");
    value = (value << 5) | index;
    bits += 5;
    if (bits >= 8) {
      out.push((value >>> (bits - 8)) & 255);
      bits -= 8;
    }
  }
  return Buffer.from(out);
}

/** A new random secret: 20 bytes, the size RFC 4226 recommends. */
export const newSecret = () => base32Encode(crypto.randomBytes(20));

/** The code for one counter value (RFC 4226 "HOTP"). */
export function codeAt(secret: string, counter: number, digits = DIGITS): string {
  const message = Buffer.alloc(8);
  message.writeBigUInt64BE(BigInt(counter));
  const hash = crypto.createHmac("sha1", base32Decode(secret)).update(message).digest();
  const offset = hash[hash.length - 1] & 0xf;
  const number = (hash.readUInt32BE(offset) & 0x7fffffff) % 10 ** digits;
  return String(number).padStart(digits, "0");
}

export const stepAt = (ms: number) => Math.floor(ms / 1000 / STEP_SECONDS);

/**
 * The time step a code belongs to, or null. One step either side is
 * accepted, so a phone clock 30 seconds off still works. The caller must
 * refuse a step it has seen before, so a code cannot be used twice.
 */
export function matchStep(secret: string, code: string, now = Date.now()): number | null {
  if (!/^\d{6}$/.test(code)) return null;
  const step = stepAt(now);
  for (const candidate of [step, step - 1, step + 1]) {
    // Compared in constant time, like every secret check in the app.
    if (crypto.timingSafeEqual(Buffer.from(codeAt(secret, candidate)), Buffer.from(code))) return candidate;
  }
  return null;
}

/** The link an authenticator app reads from the QR code. */
export function otpauthUrl(secret: string, account: string, issuer = "CareQueue") {
  const label = encodeURIComponent(`${issuer}:${account}`);
  const params = new URLSearchParams({ secret, issuer, algorithm: "SHA1", digits: String(DIGITS), period: String(STEP_SECONDS) });
  return `otpauth://totp/${label}?${params}`;
}
