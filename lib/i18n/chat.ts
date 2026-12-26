import type { Language, UserRole } from "@/lib/constants";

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
    tab: "Tunji",
    title: "Tunji",
    subtitle: "Your CareQueue assistant",
    aiNotice: "Tunji is an AI and can make mistakes. For anything urgent, contact your clinic.",
    greeting: {
      patient:
        'Hello! I am Tunji. I can find you a good time to see a doctor, tell you about your bookings, and explain your health record. For example: "A morning slot next week" or "When is my next appointment?".',
      doctor:
        'Hello! I am Tunji. I can tell you about your day and your numbers, and summarise your patients\' records. For example: "Who is on my list today?" or "Summarise Ade Bello\'s last visit".',
      admin:
        'Hello! I am Tunji. I can give you your clinic\'s numbers. For example: "How many patients do we have?" or "How many patients moved to other clinics this month?".',
    } satisfies Record<UserRole, string>,
    placeholder: "Tell me what you need...",
    send: "Send",
    newChat: "New chat",
    close: "Close",
    slots: "Free slots",
    book: "Book this slot",
    booking: "Booking...",
    failed: "I ran into a problem. Please try again in a moment.",
    bookFailed: (reason: string) => `Sorry, I could not book that slot: ${reason}`,
    booked: (doctor: string, ymd: string, time: string) =>
      `Done! You are booked with ${doctor} on ${english(ymd)} at ${time}. You will get a WhatsApp message soon.`,
    day: english,
    hint: "Enter to send · Shift+Enter for a new line",
    language: "Reply language",
  },
  yo: {
    tab: "Tunji",
    title: "Tunji",
    subtitle: "Olùrànlọ́wọ́ CareQueue yín",
    aiNotice: "Tunji jẹ́ AI, ó sì lè ṣe àṣìṣe. Fún ohun kíákíá, ẹ kàn sí ilé ìwòsàn yín.",
    greeting: {
      patient:
        'Ẹ n lẹ́ o! Èmi ni Tunji. Mo lè ràn yín lọ́wọ́ láti wá àkókò tó dára láti rí dókítà, kí n sọ fún yín nípa àwọn àkókò yín, kí n sì ṣàlàyé àkọsílẹ̀ ìlera yín. Bí àpẹẹrẹ: "Àkókò òwúrọ̀ ní ọ̀sẹ̀ tó ń bọ̀".',
      doctor:
        'Ẹ n lẹ́ o! Èmi ni Tunji. Mo lè sọ fún yín nípa ọjọ́ yín àti àwọn nọ́mbà yín, kí n sì ṣàkópọ̀ àkọsílẹ̀ àwọn aláìsàn yín. Bí àpẹẹrẹ: "Ta ló wà lórí àkójọ mi lónìí?".',
      admin:
        'Ẹ n lẹ́ o! Èmi ni Tunji. Mo lè fún yín ní àwọn nọ́mbà ilé ìwòsàn yín. Bí àpẹẹrẹ: "Aláìsàn mélòó ló wà ní ilé ìwòsàn wa?".',
    } satisfies Record<UserRole, string>,
    placeholder: "Ẹ kọ ohun tí ẹ nílò...",
    send: "Fi ránṣẹ́",
    newChat: "Ìjíròrò tuntun",
    close: "Pa á dé",
    slots: "Àwọn àkókò tó wà",
    book: "Gba àkókò yìí",
    booking: "Ẹ dúró díẹ̀...",
    failed: "Ìṣòro kan ṣẹlẹ̀. Ẹ jọ̀wọ́ ẹ gbìyànjú lẹ́ẹ̀kan sí i.",
    bookFailed: (reason: string) => `Ẹ má bínú, mi ò lè gba àkókò yẹn: ${reason}`,
    booked: (doctor: string, ymd: string, time: string) =>
      `Ó ti parí! A ti kọ orúkọ yín sílẹ̀ láti rí ${doctor} ní ${digits(ymd)} ní agogo ${time}. Ẹ ó rí ìfiránṣẹ́ WhatsApp láìpẹ́.`,
    day: digits,
    hint: "Enter láti fi ránṣẹ́ · Shift+Enter fún ìlà tuntun",
    language: "Èdè ìdáhùn",
  },
} satisfies Record<Language, unknown>;

/** The greeting for a role; an unknown role gets the patient's. */
export const greetingFor = (language: Language, role: string) =>
  CHAT_TEXT[language].greeting[(role in CHAT_TEXT[language].greeting ? role : "patient") as UserRole];
