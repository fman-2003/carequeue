/**
 * All words on the public pages, in one place, so copy changes never touch
 * layout code.
 */

/**
 * The main button's words, one line per kind of user. They take turns on
 * every main button (RoleCta), and each opens sign-up with that role chosen.
 * Keep them close in length: the button is as wide as the longest.
 */
export const ROLE_CTAS = [
  { role: "patient", label: "Book an appointment", href: "/signup?role=patient" },
  { role: "doctor", label: "Join as a doctor", href: "/signup?role=doctor" },
  { role: "admin", label: "Register your clinic", href: "/signup?role=admin" },
] as const;

export const NAV_LINKS = [
  { label: "How it works", href: "/#how-it-works" },
  { label: "Why CareQueue", href: "/#why" },
  { label: "By the numbers", href: "/#numbers" },
  { label: "Product", href: "/product" },
];

export const HERO = {
  eyebrow: "Clinic booking for Nigeria",
  title: ["Book ahead.", "Skip the queue."],
  body: "Pick a doctor and a time from your phone, or ask Tunji in English or Yorùbá. CareQueue reminds you on WhatsApp, and your records follow you to any clinic on CareQueue.",
  chips: ["Skip the queue", "Records that follow you", "Chats in Yorùbá"],
};

export const WHY = {
  title: "Why patients and clinics choose CareQueue",
  cta: { label: "See the product", href: "/product" },
  tags: [
    "Book ahead",
    "WhatsApp reminders",
    "Tunji in English and Yorùbá",
    "Voice notes",
    "Waitlist",
    "One record",
    "No double booking",
    "Made for Nigeria",
  ],
  safetyLabel: "Safety",
  safety: [
    "Every record view logged",
    "Consent before records move",
    "Encrypted in transit and at rest",
    "Secure sign-in cookies",
  ],
  stats: [
    { label: "Time at the clinic", value: "−3 hrs", note: "saved per visit" },
    { label: "Missed visits", value: "−30%", note: "with WhatsApp reminders" },
    {
      label: "Freed slots",
      value: "7 in 10",
      note: "refilled from the waitlist",
    },
  ],
  steps: [
    "Book in minutes, from any phone",
    "Reminded on WhatsApp",
    "Seen on time, with your history",
    "Your record moves with you",
  ],
};

export const NUMBERS = {
  eyebrow: "Faster care starts here",
  title: "Book ahead. Arrive on time. Keep one record.",
  body: "In many Nigerian clinics the queue starts before dawn. CareQueue gives every patient a time, so the waiting room stays calm and doctors see who they expect.",
  hub: "CareQueue",
  cards: [
    { label: "Time in the waiting room", value: "Under 30 min" },
    { label: "Time to book a visit", value: "About 2 min" },
    { label: "Time to take a freed slot", value: "45 min" },
  ],
};

export type ChannelId =
  | "web"
  | "whatsapp"
  | "voice"
  | "assistant"
  | "desk"
  | "waitlist";

export const FLOW = {
  eyebrow: "How it works",
  title: "Every request, one calm queue",
  body: "Patients reach a clinic in many ways. CareQueue brings them into one schedule, so nothing gets lost and nobody waits for nothing.",
  channels: [
    { id: "web", label: "Web" },
    { id: "whatsapp", label: "WhatsApp" },
    { id: "voice", label: "Voice note" },
    { id: "assistant", label: "Tunji" },
    { id: "desk", label: "Doctor" },
    { id: "waitlist", label: "Waitlist" },
  ] as { id: ChannelId; label: string }[],
  stages: [
    {
      name: "Book",
      note: "Patients pick a doctor and a free time on the web, or ask Tunji, the CareQueue assistant, in English or Yorùbá.",
      from: ["web", "voice", "assistant"],
    },
    {
      name: "Remind",
      note: "WhatsApp confirms the booking and sends a reminder. A reply of CANCEL frees the slot at once.",
      from: ["whatsapp"],
    },
    {
      name: "Refill",
      note: "A freed slot goes to the next person on the waitlist, who has 45 minutes to accept it on WhatsApp.",
      from: ["waitlist", "whatsapp"],
    },
    {
      name: "Record",
      note: "The doctor writes up the visit. It joins one record that follows the patient to any clinic.",
      from: ["desk"],
    },
  ] as { name: string; note: string; from: ChannelId[] }[],
};

export const STATEMENT = {
  text: "We built CareQueue so no one loses a working day to a clinic queue, and every record goes where the patient goes.",
};

/**
 * The big rows of words that slide sideways as the page scrolls (WordRow).
 * Short phrases read best; each row repeats its list to fill the screen.
 */
export const WORD_ROWS = {
  home: ["Patients book ahead", "Doctors see their day", "Clinics fill gaps"],
  product: ["Booking", "Reminders", "Waitlist", "Records", "Tunji"],
} as const;

export const PRODUCT = {
  hero: {
    eyebrow: "The product",
    title: ["Booking, reminders and records,", "in one place."],
    body: "CareQueue books patients ahead, reminds them on WhatsApp, refills freed slots from a waitlist and keeps one record per patient. Patients can book by chat, in English or Yorùbá.",
  },
  worksWith: "Works with",
  overview: {
    eyebrow: "Overview",
    title: "What is CareQueue?",
    body: "CareQueue is an appointment and records platform for clinics in Nigeria. Patients book a time instead of joining a queue at dawn. Doctors see their day, each patient's history, and who is likely to miss. Clinic owners see bookings, missed visits and busy hours, and fill gaps from a waitlist.",
    cards: [
      {
        eyebrow: "Booking",
        title: "No double bookings",
        body: "The database itself refuses a second booking for the same doctor and time, so two quick taps can never both win.",
      },
      {
        eyebrow: "Privacy",
        title: "Consent before records move",
        body: "Records move to a new clinic only after the patient agrees and enters their password. Patients can see every view of their records.",
      },
      {
        eyebrow: "Language",
        title: "English and Yorùbá",
        body: "Tunji, the CareQueue assistant, reads and replies in Yorùbá. In English, patients can also speak instead of type, with voice notes of up to 30 seconds.",
      },
    ],
  },
  value: {
    eyebrow: "Value",
    title: "Less waiting. Fewer empty chairs.",
    body: "Patients get their day back. Doctors start on time. Clinics lose fewer slots to missed visits.",
    cards: [
      {
        title: "Save the day",
        body: "Patients arrive at their time, not at dawn, and the waiting room stays calm.",
      },
      {
        title: "Fill every slot",
        body: "Reminders cut missed visits, and the waitlist fills the gaps that are left.",
      },
      {
        title: "See the whole patient",
        body: "Doctors see allergies, medicines and past visits before the patient sits down.",
      },
    ],
  },
  steps: {
    eyebrow: "How it runs",
    title: "One visit, start to finish",
    items: [
      {
        name: "Book",
        note: "A patient picks a doctor and a free time, or asks Tunji to find one.",
      },
      {
        name: "Confirm",
        note: "The doctor confirms the booking, and the patient gets a WhatsApp message.",
      },
      {
        name: "Remind",
        note: "A reminder goes out the evening before the visit. Patients likely to miss get an extra check-in.",
      },
      {
        name: "Refill",
        note: "If someone cancels, the next patient on the waitlist has 45 minutes to take the slot.",
      },
      {
        name: "Visit",
        note: "The doctor sees allergies, medicines and past visits from every clinic.",
      },
      {
        name: "Record",
        note: "Notes, vitals and prescriptions join the patient's one record.",
      },
      {
        name: "Follow up",
        note: "A follow-up date goes on the record, ready for the next booking.",
      },
      {
        name: "Insights",
        note: "Clinic owners see bookings, missed visits and busy hours by day and doctor.",
      },
    ],
  },
  trust: {
    eyebrow: "Trust",
    title: "Built for health records",
    body: "Sign-in lives in a secure cookie that scripts cannot read, and every page runs under a strict content security policy. Each time a record is opened, it is logged, and the patient can see who looked.",
    facts: [
      "Access log kept for a year",
      "Two clinic changes a year at most",
      "Password check before records move",
      "Rate limits on sign-in and chat",
    ],
  },
  faq: {
    eyebrow: "FAQ",
    title: "What you need to know",
    body: "Answers to the questions patients and clinics ask us most.",
    cta: { label: "Create an account", href: "/signup" },
    items: [
      {
        topic: "Booking",
        q: "How do I book an appointment?",
        a: "Create an account and choose your clinic. Then pick a doctor and a free time, or ask Tunji, the CareQueue assistant, to find a slot for you.",
      },
      {
        topic: "Language",
        q: "Can I use CareQueue in Yorùbá?",
        a: "Tunji, the assistant, can. Switch Tunji to Yorùbá and it reads and replies in Yorùbá. Voice notes work in English only, so in Yorùbá please type. The rest of the app and the notifications are in English.",
      },
      {
        topic: "WhatsApp",
        q: "What messages will I get on WhatsApp?",
        a: "A message when you book and when the doctor confirms, a reminder the evening before your visit, and offers of earlier slots if you join a waitlist. Each message has a Cancel button if you cannot come.",
      },
      {
        topic: "Records",
        q: "Who can see my medical records?",
        a: "Doctors at your current clinic. If you change clinic, you agree first and the old clinic loses access. You can see every time someone opened your records.",
      },
      {
        topic: "Clinics",
        q: "How does a clinic join CareQueue?",
        a: "A clinic owner creates the clinic, then invites doctors with one-time codes. Patients choose the clinic in their settings.",
      },
    ],
  },
  close: {
    title: "Take back your day.",
    body: "Book your next clinic visit ahead.",
  },
};

/** The made-up clinic day shown in the product page's app frame and step visuals. */
export const APP_DEMO = {
  date: "Thursday, 3 December",
  nav: ["Overview", "Appointments", "Book", "Waitlist", "My patients"],
  rows: [
    {
      patient: "Adaeze Okafor",
      doctor: "Dr Bisi Adeleke",
      time: "08:30",
      status: "completed",
      risk: "Low",
    },
    {
      patient: "Tunde Bakare",
      doctor: "Dr Emeka Nwosu",
      time: "09:00",
      status: "confirmed",
      risk: "Low",
    },
    {
      patient: "Funmilayo Adeyemi",
      doctor: "Dr Bisi Adeleke",
      time: "09:30",
      status: "confirmed",
      risk: "High",
    },
    {
      patient: "Ibrahim Musa",
      doctor: "Dr Emeka Nwosu",
      time: "10:00",
      status: "pending",
      risk: "Medium",
    },
    {
      patient: "Chiamaka Eze",
      doctor: "Dr Bisi Adeleke",
      time: "10:30",
      status: "confirmed",
      risk: "Low",
    },
    {
      patient: "Kehinde Ojo",
      doctor: "Dr Emeka Nwosu",
      time: "11:00",
      status: "pending",
      risk: "Low",
    },
  ],
  toast:
    "Hi Funmilayo, this is a reminder about your appointment at Ilorin Family Clinic. Thu 3 Dec at 09:30.",
  access: [
    {
      who: "Dr Bisi Adeleke",
      what: "Opened your visit notes",
      where: "Ilorin Family Clinic",
      when: "Today, 09:41",
    },
    {
      who: "Dr Bisi Adeleke",
      what: "Opened your health profile",
      where: "Ilorin Family Clinic",
      when: "Today, 09:38",
    },
    {
      who: "Dr Emeka Nwosu",
      what: "Opened your lab result",
      where: "Ilorin Family Clinic",
      when: "2 Dec, 14:05",
    },
  ],
};

export const FOOTER = {
  links: [
    { label: "Product", href: "/product" },
    { label: "How it works", href: "/#how-it-works" },
    { label: "Sign in", href: "/login" },
    { label: "Create an account", href: "/signup" },
  ],
  blurb:
    "Clinic booking, WhatsApp reminders and one record per patient, for clinics in Nigeria.",
  email: "olatunjifulfilment95@gmail.com",
  legal: "Product names and logos are trademarks of their owners.",
};
