/**
 * Phone numbers are saved in one form: "+234" and the 10-digit number
 * (E.164, the international format). WhatsApp addresses people by the
 * same digits without the "+".
 */

/** A Nigerian mobile number written the local way: "0803..." */
const LOCAL_NG = /^0[789][01]\d{8}$/;

/** "08031234567" -> "+2348031234567". Any other value is only trimmed. */
export function toE164(phone: string): string {
  const value = phone.trim();
  return LOCAL_NG.test(value) ? `+234${value.slice(1)}` : value;
}

/** "+2348031234567" -> "2348031234567", the form WhatsApp uses. */
export function waId(phone: string): string {
  return toE164(phone).replace(/\D/g, "");
}

/**
 * Every form one number may be saved in. Phones saved before this change
 * can still be "080...", so lookups try both until the migration has run
 * (npm run db:phones).
 */
export function phoneVariants(phone: string): string[] {
  const e164 = toE164(phone.startsWith("+") || phone.startsWith("0") ? phone : `+${phone}`);
  const variants = [e164];
  if (e164.startsWith("+234")) variants.push(`0${e164.slice(4)}`, e164.slice(1));
  return variants;
}
