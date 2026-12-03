import type { Language } from "@/lib/constants";

/**
 * The chat panel's own words in English and Yoruba. The replies come from
 * the model in the chosen language; these are the buttons and notices
 * around them. Yoruba text should be checked by a native speaker.
 */
const digits = (ymd: string) => `${ymd.slice(8, 10)}/${ymd.slice(5, 7)}`;
const english = (ymd: string) =>
  new Date(`${ymd}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" });

export const CHAT_TEXT = {
  en: {
    tab: "Assistant",
    title: "Booking assistant",
    subtitle: "Powered by Claude",
    greeting:
      'Hello! I can help you find a good time to see a doctor. Tell me what you need, for example: "A morning slot next week" or "Any time with my doctor on Friday".',
    placeholder: "Tell me what you need...",
    send: "Send",
    newChat: "New chat",
    close: "Close",
    slots: "Free slots",
    book: "Book this slot",
    booking: "Booking...",
    noClinic: "Choose your clinic in Settings first, then I can find slots for you.",
    failed: "I ran into a problem. Please try again in a moment.",
    bookFailed: (reason: string) => `Sorry, I could not book that slot: ${reason}`,
    booked: (doctor: string, ymd: string, time: string) =>
      `Done! You are booked with ${doctor} on ${english(ymd)} at ${time}. You will get a WhatsApp message soon.`,
    day: english,
    hint: "Enter to send · Shift+Enter for a new line",
    language: "Reply language",
  },
  yo: {
    tab: "Olùrànlọ́wọ́",
    title: "Olùrànlọ́wọ́ àkókò dókítà",
    subtitle: "Claude ló ń ṣiṣẹ́ rẹ̀",
    greeting:
      'Ẹ n lẹ́ o! Mo lè ràn yín lọ́wọ́ láti wá àkókò tó dára láti rí dókítà. Ẹ sọ ohun tí ẹ fẹ́ fún mi, bí àpẹẹrẹ: "Àkókò òwúrọ̀ ní ọ̀sẹ̀ tó ń bọ̀" tàbí "Ìgbàkígbà pẹ̀lú dókítà mi ní ọjọ́ Ẹtì".',
    placeholder: "Ẹ kọ ohun tí ẹ nílò...",
    send: "Fi ránṣẹ́",
    newChat: "Ìjíròrò tuntun",
    close: "Pa á dé",
    slots: "Àwọn àkókò tó wà",
    book: "Gba àkókò yìí",
    booking: "Ẹ dúró díẹ̀...",
    noClinic: "Ẹ kọ́kọ́ yan ilé ìwòsàn yín ní Settings, lẹ́yìn náà màá bá yín wá àkókò.",
    failed: "Ìṣòro kan ṣẹlẹ̀. Ẹ jọ̀wọ́ ẹ gbìyànjú lẹ́ẹ̀kan sí i.",
    bookFailed: (reason: string) => `Ẹ má bínú, mi ò lè gba àkókò yẹn: ${reason}`,
    booked: (doctor: string, ymd: string, time: string) =>
      `Ó ti parí! A ti kọ orúkọ yín sílẹ̀ láti rí ${doctor} ní ${digits(ymd)} ní agogo ${time}. Ẹ ó rí ìfiránṣẹ́ WhatsApp láìpẹ́.`,
    day: digits,
    hint: "Enter láti fi ránṣẹ́ · Shift+Enter fún ìlà tuntun",
    language: "Èdè ìdáhùn",
  },
} satisfies Record<Language, unknown>;
