import type { ActionKind, Language, UserRole } from "@/lib/constants";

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
    actions: "Tap to confirm",
    button: {
      book: "Book",
      join_waitlist: "Join waitlist",
      confirm_visit: "Confirm",
      accept_request: "Accept",
      decline_request: "Decline",
      revoke_invite: "Revoke",
    } satisfies Record<ActionKind, string>,
    done: {
      book: "Done! The visit is booked. A WhatsApp message will follow.",
      join_waitlist: "Done! You are on the waitlist. You will get a message if an earlier slot frees up.",
      confirm_visit: "Visit confirmed. The patient has been told.",
      accept_request: "Request accepted. The patient has been told.",
      decline_request: "Request declined. The patient has been told.",
      revoke_invite: "The invite code is revoked.",
    } satisfies Record<ActionKind, string>,
    working: "Please wait...",
    expires: (ymd: string) => `Expires ${english(ymd)}`,
    failed: "I ran into a problem. Please try again in a moment.",
    actionFailed: (reason: string) => `Sorry, that did not work: ${reason}`,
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
    actions: "Ẹ tẹ̀ ẹ́ láti fọwọ́ sí i",
    button: {
      book: "Gba àkókò yìí",
      join_waitlist: "Wọ waitlist",
      confirm_visit: "Fọwọ́ sí i",
      accept_request: "Gbà á",
      decline_request: "Kọ̀ ọ́",
      revoke_invite: "Fagilé e",
    } satisfies Record<ActionKind, string>,
    done: {
      book: "Ó ti parí! A ti gba àkókò náà. Ìfiránṣẹ́ WhatsApp yóò tẹ̀lé e.",
      join_waitlist: "Ó ti parí! Ẹ ti wà lórí waitlist. A ó fi ìfiránṣẹ́ ránṣẹ́ sí yín tí àkókò tó ṣáájú bá ṣí sílẹ̀.",
      confirm_visit: "A ti fọwọ́ sí ìpàdé náà. A ti sọ fún aláìsàn náà.",
      accept_request: "A ti gba ìbéèrè náà. A ti sọ fún aláìsàn náà.",
      decline_request: "A ti kọ ìbéèrè náà. A ti sọ fún aláìsàn náà.",
      revoke_invite: "A ti fagilé kóòdù ìpè náà.",
    } satisfies Record<ActionKind, string>,
    working: "Ẹ dúró díẹ̀...",
    expires: (ymd: string) => `Yóò parí ní ${digits(ymd)}`,
    failed: "Ìṣòro kan ṣẹlẹ̀. Ẹ jọ̀wọ́ ẹ gbìyànjú lẹ́ẹ̀kan sí i.",
    actionFailed: (reason: string) => `Ẹ má bínú, kò ṣiṣẹ́: ${reason}`,
    day: digits,
    hint: "Enter láti fi ránṣẹ́ · Shift+Enter fún ìlà tuntun",
    language: "Èdè ìdáhùn",
  },
} satisfies Record<Language, unknown>;

/** The greeting for a role; an unknown role gets the patient's. */
export const greetingFor = (language: Language, role: string) =>
  CHAT_TEXT[language].greeting[(role in CHAT_TEXT[language].greeting ? role : "patient") as UserRole];
