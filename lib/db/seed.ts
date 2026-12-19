/**
 * npm run seed
 *
 * Wipes the test database and fills it with realistic data:
 *   - 3 clinics with different hours, 1 admin and 4 doctors each
 *   - 150 patients, 5 of whom changed clinic
 *   - about 180 days of past visits and 21 days of upcoming bookings,
 *     on real slots, never double booked
 *   - visit records, medical profiles, waitlist entries, invite codes
 * Then it trains the no-show model and scores the upcoming bookings.
 *
 * Runs with tsx (see package.json), which reads the "@/" path alias.
 */
import mongoose from "mongoose";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { fakerEN_NG as faker } from "@faker-js/faker";
import { connectDB } from "@/lib/db";
import { ALL_MODELS, syncAllIndexes } from "@/lib/db/models";
import User from "@/lib/models/User";
import Clinic from "@/lib/models/Clinic";
import Appointment, { type AppointmentStatus } from "@/lib/models/Appointment";
import Waitlist from "@/lib/models/Waitlist";
import VisitRecord from "@/lib/models/VisitRecord";
import MedicalProfile from "@/lib/models/MedicalProfile";
import ClinicTransfer, { TRANSFER_REASONS } from "@/lib/models/ClinicTransfer";
import InviteCode from "@/lib/models/InviteCode";
import { generateAllSlots } from "@/lib/utils/generateSlots";
import { doctorSlots, doctorWorksOn, gridTimes, type ClinicHours } from "@/lib/utils/schedule";
import { addDays, dateOnly, lagosToday, parseTimeSlot, slotTimes, weekday } from "@/lib/utils/time";
import { predictNoShow, trainModel } from "@/lib/services/prediction.service";

/**
 * Seed passwords. Set SEED_*_PASSWORD to choose them; otherwise a random
 * one is made per run and printed once at the end. Never hardcoded.
 */
const ADMIN_EMAIL = process.env.SEED_ADMIN_EMAIL || "admin@carequeue.local";
const ADMIN_PASSWORD = process.env.SEED_ADMIN_PASSWORD || generatePassword();
const STAFF_PASSWORD = process.env.SEED_STAFF_PASSWORD || generatePassword();
const PATIENT_PASSWORD = process.env.SEED_PATIENT_PASSWORD || generatePassword();

function generatePassword() {
  // Meets the signup rules: long enough, a letter and a digit.
  return "Cq" + crypto.randomBytes(12).toString("base64url").slice(0, 16) + "7";
}

const PAST_DAYS = 180;
const FUTURE_DAYS = 21;
const DOCTORS_PER_CLINIC = 4;
const PATIENTS_PER_CLINIC = 50;
const DAY_MS = 24 * 60 * 60 * 1000;

const CLINICS = [
  {
    key: "ilorin",
    name: "Ilorin Family Health Centre",
    address: "Taiwo Road, Ilorin",
    state: "Kwara",
    lga: "Ilorin West",
    openingTime: "08:00",
    closingTime: "16:00",
    slotDurationMinutes: 30,
    workingDays: [1, 2, 3, 4, 5],
  },
  {
    key: "lagos",
    name: "Lekki Community Clinic",
    address: "Admiralty Way, Lekki Phase 1",
    state: "Lagos",
    lga: "Eti-Osa",
    openingTime: "08:00",
    closingTime: "18:00",
    slotDurationMinutes: 30,
    workingDays: [1, 2, 3, 4, 5, 6],
  },
  {
    key: "ibadan",
    name: "Bodija Medical Centre",
    address: "Awolowo Avenue, Bodija",
    state: "Oyo",
    lga: "Ibadan North",
    openingTime: "09:00",
    closingTime: "15:00",
    slotDurationMinutes: 20,
    workingDays: [1, 2, 3, 4, 5],
  },
];

/** Common complaints at a Nigerian general clinic, with a fitting plan. */
const CONDITIONS = [
  {
    complaint: "Fever, headache and body pains for 3 days",
    diagnosis: "Uncomplicated malaria",
    plan: "Oral antimalarial, fluids and rest. Return if the fever lasts beyond 3 days.",
    rx: [
      { medication: "Artemether-lumefantrine 80/480mg", dosage: "1 tablet", frequency: "Twice daily", duration: "3 days", instructions: "Take after food" },
      { medication: "Paracetamol 500mg", dosage: "2 tablets", frequency: "Three times daily", duration: "3 days" },
    ],
    labs: ["Malaria rapid test"],
    chronic: false,
  },
  {
    complaint: "High fever and stomach pain for one week",
    diagnosis: "Suspected typhoid fever",
    plan: "Antibiotics, oral fluids, safe drinking water. Review results in 3 days.",
    rx: [{ medication: "Ciprofloxacin 500mg", dosage: "1 tablet", frequency: "Twice daily", duration: "7 days" }],
    labs: ["Full blood count", "Blood culture"],
    chronic: false,
  },
  {
    complaint: "Routine blood pressure review",
    diagnosis: "Essential hypertension, controlled",
    plan: "Continue medication, reduce salt, walk 30 minutes a day. Review in 4 weeks.",
    rx: [{ medication: "Amlodipine 5mg", dosage: "1 tablet", frequency: "Once daily", duration: "30 days" }],
    labs: ["Electrolytes, urea and creatinine"],
    chronic: "Hypertension",
  },
  {
    complaint: "Thirst and passing urine often",
    diagnosis: "Type 2 diabetes, review",
    plan: "Continue metformin, diet advice given. Check sugar levels before next visit.",
    rx: [{ medication: "Metformin 500mg", dosage: "1 tablet", frequency: "Twice daily", duration: "30 days", instructions: "Take with meals" }],
    labs: ["Fasting blood sugar", "HbA1c"],
    chronic: "Type 2 diabetes",
  },
  {
    complaint: "Cough and catarrh for 5 days",
    diagnosis: "Upper respiratory tract infection",
    plan: "Antibiotics, warm fluids and steam. Return if breathing becomes hard.",
    rx: [{ medication: "Amoxicillin 500mg", dosage: "1 capsule", frequency: "Three times daily", duration: "5 days" }],
    labs: [],
    chronic: false,
  },
  {
    complaint: "Burning upper stomach pain after meals",
    diagnosis: "Peptic ulcer disease",
    plan: "Acid reducer, small regular meals, avoid painkillers like ibuprofen.",
    rx: [{ medication: "Omeprazole 20mg", dosage: "1 capsule", frequency: "Once daily", duration: "14 days", instructions: "Take before breakfast" }],
    labs: ["H. pylori stool test"],
    chronic: false,
  },
  {
    complaint: "Painful, swollen knees",
    diagnosis: "Osteoarthritis of both knees",
    plan: "Pain relief, weight control and knee exercises. Physiotherapy referral.",
    rx: [{ medication: "Diclofenac 50mg", dosage: "1 tablet", frequency: "Twice daily", duration: "7 days", instructions: "Take after food" }],
    labs: [],
    chronic: "Osteoarthritis",
  },
  {
    complaint: "Burning pain when passing urine",
    diagnosis: "Urinary tract infection",
    plan: "Antibiotics and plenty of water. Return if fever or back pain starts.",
    rx: [{ medication: "Nitrofurantoin 100mg", dosage: "1 capsule", frequency: "Twice daily", duration: "5 days" }],
    labs: ["Urinalysis", "Urine culture"],
    chronic: false,
  },
] as const;

// ─── small random helpers (seeded, so every run looks alike) ─────────
faker.seed(20261203);
const rand = () => faker.number.float({ min: 0, max: 1 });
const int = (min: number, max: number) => faker.number.int({ min, max });
const pick = <T>(items: readonly T[]) => faker.helpers.arrayElement(items);
const id = () => new mongoose.Types.ObjectId();

const usedPhones = new Set<string>();
function phone() {
  const prefixes = ["803", "806", "813", "816", "703", "706", "810", "814", "903", "906", "802", "808", "701", "805", "815"];
  let value = "";
  do value = `+234${pick(prefixes)}${faker.string.numeric(7)}`;
  while (usedPhones.has(value));
  usedPhones.add(value);
  return value;
}

/** Morning slots are busier, the last slots of the day quieter. */
function slotWeight(timeSlot: string) {
  const hour = Math.floor(parseTimeSlot(timeSlot).start / 60);
  if (hour >= 9 && hour <= 11) return 3;
  if (hour === 8 || hour === 12) return 2;
  if (hour >= 16) return 0.7;
  return 1.2;
}

const WEEKDAY_LOAD = [0, 1.25, 1.05, 1, 0.95, 0.85, 0.7];

/**
 * The last doctor at each clinic works part-time, so doctor hours show up
 * in the data: every other clinic day, about four hours from the third slot.
 */
function scheduleOf(clinic: ClinicHours & { workingDays: number[] }, doctorIndex: number) {
  if (doctorIndex !== DOCTORS_PER_CLINIC - 1) return null;
  const times = gridTimes(clinic);
  const start = Math.min(2, times.length - 2);
  const end = Math.min(times.length - 1, start + Math.round(240 / clinic.slotDurationMinutes));
  return { workingDays: clinic.workingDays.filter((_, i) => i % 2 === 0), startTime: times[start], endTime: times[end] };
}

function pickLeadDays() {
  const r = rand();
  if (r < 0.25) return int(0, 1);
  if (r < 0.7) return int(2, 7);
  return int(8, 21);
}

type SeedPatient = {
  _id: mongoose.Types.ObjectId;
  name: string;
  clinicIndex: number;
  /** For patients who changed clinic: where they were before, and when they moved (day offset). */
  movedFrom?: { clinicIndex: number; day: number };
  noShowBase: number;
  conditionIndex: number;
};

function clinicOn(patient: SeedPatient, day: number) {
  if (patient.movedFrom && day < patient.movedFrom.day) return patient.movedFrom.clinicIndex;
  return patient.clinicIndex;
}

async function seed() {
  // This script deletes everything. Refuse to run against production.
  if (process.env.NODE_ENV === "production" && !process.env.ALLOW_DESTRUCTIVE_SEED) {
    console.error("Refusing to seed with NODE_ENV=production. This wipes all data. Set ALLOW_DESTRUCTIVE_SEED=1 to override.");
    process.exit(1);
  }
  if (/prod/i.test(process.env.MONGODB_URI || "") && !process.env.ALLOW_DESTRUCTIVE_SEED) {
    console.error("MONGODB_URI looks like a production database and this script deletes all data. Set ALLOW_DESTRUCTIVE_SEED=1 to override.");
    process.exit(1);
  }

  await connectDB();

  console.log("Clearing every collection...");
  // The driver's own deleteMany: the models' types differ too much for one call.
  for (const model of ALL_MODELS) await model.collection.deleteMany({});
  await syncAllIndexes();

  const now = Date.now();
  const today = lagosToday();

  // Hash once per password. insertMany skips the save hook that hashes.
  const [adminHash, staffHash, patientHash] = await Promise.all(
    [ADMIN_PASSWORD, STAFF_PASSWORD, PATIENT_PASSWORD].map((p) => bcrypt.hash(p, 12)),
  );

  // ─── clinics, admins, doctors ──────────────────────────────────────
  const clinicIds = CLINICS.map(() => id());
  const adminIds = CLINICS.map(() => id());
  const doctorIds = CLINICS.map(() => Array.from({ length: DOCTORS_PER_CLINIC }, () => id()));

  const staff = CLINICS.flatMap((clinic, c) => [
    {
      _id: adminIds[c],
      name: c === 0 ? "Fulfilment Olatunji" : faker.person.fullName(),
      email: c === 0 ? ADMIN_EMAIL : `admin.${clinic.key}@carequeue.local`,
      password: adminHash,
      role: "admin",
      phone: phone(),
      clinicId: clinicIds[c],
      isVerified: true,
    },
    ...doctorIds[c].map((doctorId, d) => ({
      _id: doctorId,
      name: faker.person.fullName(),
      email: `doctor${d + 1}.${clinic.key}@carequeue.local`,
      password: staffHash,
      role: "doctor",
      phone: phone(),
      clinicId: clinicIds[c],
      schedule: scheduleOf(clinic, d),
      isVerified: true,
    })),
  ]);

  await Clinic.insertMany(
    CLINICS.map((clinic, c) => ({
      _id: clinicIds[c],
      name: clinic.name,
      address: clinic.address,
      phone: phone(),
      email: `${clinic.key}@carequeue.local`,
      state: clinic.state,
      lga: clinic.lga,
      openingTime: clinic.openingTime,
      closingTime: clinic.closingTime,
      slotDurationMinutes: clinic.slotDurationMinutes,
      workingDays: clinic.workingDays,
      adminId: adminIds[c],
      createdAt: new Date(now - (PAST_DAYS + 30) * DAY_MS),
    })),
  );

  // ─── patients ──────────────────────────────────────────────────────
  const patients: SeedPatient[] = [];
  CLINICS.forEach((_, c) => {
    for (let i = 0; i < PATIENTS_PER_CLINIC; i++) {
      const r = rand();
      patients.push({
        _id: id(),
        name: faker.person.fullName(),
        clinicIndex: c,
        // Most people turn up; a few often do not. The model learns this.
        noShowBase: r < 0.7 ? 0.04 : r < 0.9 ? 0.18 : 0.42,
        conditionIndex: int(0, CONDITIONS.length - 1),
      });
    }
  });

  // Five patients changed clinic 25 to 90 days ago.
  const movers = [
    { from: 0, to: 2 },
    { from: 0, to: 2 },
    { from: 1, to: 0 },
    { from: 1, to: 2 },
    { from: 2, to: 1 },
  ];
  const transfers = movers.map(({ from, to }, i) => {
    const patient = patients.filter((p) => p.clinicIndex === from && !p.movedFrom)[i];
    const day = -int(25, 90);
    patient.movedFrom = { clinicIndex: from, day };
    patient.clinicIndex = to;
    const at = slotTimes(addDays(today, day), "12:00 - 12:30").startsAt;
    return {
      patientId: patient._id,
      fromClinicId: clinicIds[from],
      toClinicId: clinicIds[to],
      reason: pick(TRANSFER_REASONS.filter((r) => r !== "other")),
      consentAt: at,
      cancelledAppointmentIds: [],
      createdAt: at,
    };
  });

  const patientDocs = patients.map((p, i) => {
    const c = p.clinicIndex;
    // Ilorin and Ibadan are mostly Yoruba-speaking; Lagos less so.
    const yorubaShare = CLINICS[c].key === "lagos" ? 0.15 : 0.4;
    return {
      _id: p._id,
      name: p.name,
      email: `patient${i + 1}@carequeue.local`,
      password: patientHash,
      role: "patient",
      phone: phone(),
      clinicId: clinicIds[c],
      preferredDoctorId: rand() < 0.5 ? pick(doctorIds[c]) : null,
      preferredLanguage: rand() < yorubaShare ? "yo" : "en",
      isVerified: true,
      createdAt: new Date(now - (PAST_DAYS + int(1, 60)) * DAY_MS),
    };
  });

  await User.insertMany([...staff, ...patientDocs]);
  await ClinicTransfer.insertMany(transfers);

  // ─── appointments ──────────────────────────────────────────────────
  type SeedAppointment = {
    _id: mongoose.Types.ObjectId;
    patientId: mongoose.Types.ObjectId;
    clinicId: mongoose.Types.ObjectId;
    doctorId: mongoose.Types.ObjectId;
    date: Date;
    timeSlot: string;
    startsAt: Date;
    endsAt: Date;
    reason: string;
    status: AppointmentStatus;
    reminderSent: boolean;
    createdAt: Date;
    updatedAt: Date;
  };
  const appointments: SeedAppointment[] = [];
  const patientById = new Map(patients.map((p) => [String(p._id), p]));

  CLINICS.forEach((clinic, c) => {
    const slots = generateAllSlots(clinic);
    const weights = slots.map(slotWeight);
    const capacity = slots.length * DOCTORS_PER_CLINIC;
    // Each doctor is only booked inside their own days and hours.
    const hours = new Map(
      doctorIds[c].map((doctorId, d) => {
        const schedule = scheduleOf(clinic, d);
        return [String(doctorId), { schedule, slots: new Set(doctorSlots(clinic, schedule)) }];
      }),
    );

    for (let day = -PAST_DAYS; day <= FUTURE_DAYS; day++) {
      const ymd = addDays(today, day);
      const dow = weekday(ymd);
      if (!clinic.workingDays.includes(dow)) continue;

      // Past days run at a steady share of capacity; the next week is
      // busy and bookings thin out further ahead.
      const fill = day < 0 ? 0.075 : day <= 7 ? 0.22 : Math.max(0.04, 0.22 - (day - 7) * 0.013);
      const count = Math.round(capacity * fill * WEEKDAY_LOAD[dow] * (0.8 + rand() * 0.4));

      const pool = patients.filter((p) => clinicOn(p, day) === c);
      const takenSlots = new Set<string>();
      const seenToday = new Set<string>();

      for (let n = 0; n < count; n++) {
        let doctorId: mongoose.Types.ObjectId | null = null;
        let timeSlot = "";
        for (let tries = 0; tries < 12 && !doctorId; tries++) {
          const d = pick(doctorIds[c]);
          const s = faker.helpers.weightedArrayElement(slots.map((value, i) => ({ value, weight: weights[i] })));
          const own = hours.get(String(d))!;
          if (!takenSlots.has(`${d}|${s}`) && own.slots.has(s) && doctorWorksOn(ymd, clinic, own.schedule)) {
            doctorId = d;
            timeSlot = s;
          }
        }
        const patient = pool.filter((p) => !seenToday.has(String(p._id)))[int(0, Math.max(0, pool.length - seenToday.size - 1))];
        if (!doctorId || !patient) continue;
        takenSlots.add(`${doctorId}|${timeSlot}`);
        seenToday.add(String(patient._id));

        const { startsAt, endsAt } = slotTimes(ymd, timeSlot);
        const lead = pickLeadDays();
        let createdAt = new Date(startsAt.getTime() - lead * DAY_MS - int(1, 10) * 3600_000);
        if (createdAt.getTime() > now) createdAt = new Date(now - int(1, 48) * 3600_000);

        const condition = CONDITIONS[rand() < 0.6 ? patient.conditionIndex : int(0, CONDITIONS.length - 1)];
        let status: AppointmentStatus;
        if (startsAt.getTime() < now) {
          const hour = Math.floor(parseTimeSlot(timeSlot).start / 60);
          const noShow =
            patient.noShowBase +
            (lead > 7 ? 0.08 : 0) +
            (hour <= 8 || hour >= 15 ? 0.06 : 0) +
            (dow === 1 ? 0.03 : 0);
          const r = rand();
          status = r < 0.07 ? "cancelled" : r < 0.07 + noShow ? "no-show" : "completed";
        } else {
          const r = rand();
          status = r < 0.05 ? "cancelled" : day <= 2 || r < 0.6 ? "confirmed" : "pending";
        }

        appointments.push({
          _id: id(),
          patientId: patient._id,
          clinicId: clinicIds[c],
          doctorId,
          date: dateOnly(ymd),
          timeSlot,
          startsAt,
          endsAt,
          reason: condition.complaint,
          status,
          reminderSent: startsAt.getTime() - now < DAY_MS,
          createdAt,
          updatedAt: startsAt.getTime() < now ? endsAt : createdAt,
        });
      }
    }
  });

  await Appointment.insertMany(appointments);

  // ─── visit records for most completed visits ───────────────────────
  const records = appointments
    .filter((a) => a.status === "completed" && rand() < 0.8)
    .map((a) => {
      const patient = patientById.get(String(a.patientId))!;
      const condition = CONDITIONS.find((x) => x.complaint === a.reason) ?? CONDITIONS[patient.conditionIndex];
      const temp = condition.diagnosis.includes("malaria") || condition.diagnosis.includes("typhoid") ? 38 + rand() * 1.4 : 36.4 + rand() * 0.6;
      const systolic = condition.chronic === "Hypertension" ? int(130, 150) : int(110, 130);
      return {
        appointmentId: a._id,
        patientId: a.patientId,
        doctorId: a.doctorId,
        clinicId: a.clinicId,
        vitals: {
          bloodPressure: `${systolic}/${int(70, 95)}`,
          temperature: Math.round(temp * 10) / 10,
          pulseRate: int(64, 98),
          respiratoryRate: int(14, 20),
          oxygenSaturation: int(95, 99),
          weight: int(52, 98),
        },
        chiefComplaint: condition.complaint,
        diagnosis: condition.diagnosis,
        clinicalNotes: `Patient alert and well oriented. ${pick(["No distress.", "Mild distress.", "Looks tired."])} History and examination fit the diagnosis.`,
        treatmentPlan: condition.plan,
        prescriptions: condition.rx,
        labTestsOrdered: condition.labs,
        followUpDate: condition.chronic ? new Date(a.startsAt.getTime() + 28 * DAY_MS) : undefined,
        createdAt: a.endsAt,
        updatedAt: a.endsAt,
      };
    });
  await VisitRecord.insertMany(records);

  // ─── medical profiles for three in four patients ───────────────────
  const BLOOD = [
    { value: "O+", weight: 50 }, { value: "A+", weight: 22 }, { value: "B+", weight: 20 }, { value: "AB+", weight: 3 },
    { value: "O-", weight: 2 }, { value: "A-", weight: 1.5 }, { value: "B-", weight: 1 }, { value: "AB-", weight: 0.5 },
  ];
  const GENOTYPE = [
    { value: "AA", weight: 74 }, { value: "AS", weight: 23 }, { value: "AC", weight: 1 }, { value: "SS", weight: 1.5 }, { value: "SC", weight: 0.5 },
  ];
  const profiles = patients
    .filter(() => rand() < 0.75)
    .map((p) => {
      const condition = CONDITIONS[p.conditionIndex];
      return {
        patientId: p._id,
        bloodGroup: faker.helpers.weightedArrayElement(BLOOD),
        genotype: faker.helpers.weightedArrayElement(GENOTYPE),
        dateOfBirth: faker.date.birthdate({ min: 18, max: 78, mode: "age" }),
        gender: pick(["male", "female"]),
        height: int(150, 190),
        weight: int(50, 100),
        allergies: rand() < 0.12 ? [pick(["Penicillin", "Sulfa drugs", "Groundnuts", "Seafood"])] : [],
        chronicConditions: condition.chronic ? [condition.chronic] : [],
        currentMedications: condition.chronic
          ? condition.rx.map((r) => ({ name: r.medication, dosage: r.dosage, frequency: r.frequency }))
          : [],
        pastSurgeries: rand() < 0.1 ? [pick(["Appendectomy", "Caesarean section", "Hernia repair"])] : [],
        familyHistory: rand() < 0.3 ? [pick(["Hypertension", "Diabetes", "Sickle cell disease", "Asthma"])] : [],
        emergencyContact: {
          name: faker.person.fullName(),
          relationship: pick(["Spouse", "Parent", "Sibling", "Child"]),
          phone: phone(),
        },
        insuranceProvider: rand() < 0.35 ? "NHIA" : undefined,
        insuranceNumber: undefined as string | undefined,
      };
    })
    .map((profile) => ({ ...profile, insuranceNumber: profile.insuranceProvider ? `NHIA-${faker.string.numeric(8)}` : undefined }));
  await MedicalProfile.insertMany(profiles);

  // ─── waitlist: some patients want an earlier slot ──────────────────
  const waitable = appointments.filter(
    (a) => a.startsAt.getTime() > now + 5 * DAY_MS && (a.status === "confirmed" || a.status === "pending"),
  );
  await Waitlist.insertMany(
    faker.helpers.arrayElements(waitable, Math.min(18, waitable.length)).map((a) => ({
      patientId: a.patientId,
      clinicId: a.clinicId,
      doctorId: a.doctorId,
      appointmentId: a._id,
      date: a.date,
      timeSlot: a.timeSlot,
      status: "waiting",
      createdAt: new Date(Math.max(a.createdAt.getTime(), now - int(1, 5) * DAY_MS)),
    })),
  );

  // ─── invite codes: one used per doctor, one open per clinic ────────
  const code = () => "CQ-" + crypto.randomBytes(12).toString("base64url");
  await InviteCode.insertMany([
    ...doctorIds.flatMap((ids, c) =>
      ids.map((doctorId) => ({
        code: code(),
        clinicId: clinicIds[c],
        createdBy: adminIds[c],
        expiresAt: null,
        usedBy: doctorId,
        usedAt: new Date(now - (PAST_DAYS + 20) * DAY_MS),
        createdAt: new Date(now - (PAST_DAYS + 21) * DAY_MS),
      })),
    ),
    ...clinicIds.map((clinicId, c) => ({
      code: code(),
      clinicId,
      createdBy: adminIds[c],
      expiresAt: new Date(now + 7 * DAY_MS),
    })),
  ]);

  // ─── train the no-show model, then score upcoming bookings ─────────
  console.log("Training the no-show model...");
  const trained = await trainModel();
  const upcoming = appointments.filter(
    (a) => a.startsAt.getTime() >= now && (a.status === "pending" || a.status === "confirmed"),
  );
  if (trained) {
    for (let i = 0; i < upcoming.length; i += 20) {
      const batch = upcoming.slice(i, i + 20);
      const scores = await Promise.all(
        batch.map((a) => predictNoShow(String(a.patientId), a.date, a.createdAt, a.timeSlot)),
      );
      await Appointment.bulkWrite(
        batch.flatMap((a, j) =>
          scores[j] ? [{ updateOne: { filter: { _id: a._id }, update: { $set: { noShowRisk: scores[j]!.score } } } }] : [],
        ),
      );
    }
  }

  // ─── summary ────────────────────────────────────────────────────────
  const byStatus = appointments.reduce<Record<string, number>>((acc, a) => {
    acc[a.status] = (acc[a.status] ?? 0) + 1;
    return acc;
  }, {});
  console.log("─────────────────────────────────────");
  console.log("Seed complete");
  console.log(`Clinics ${CLINICS.length} · doctors ${DOCTORS_PER_CLINIC * CLINICS.length} · patients ${patients.length} · transfers ${transfers.length}`);
  console.log(`Appointments ${appointments.length}`, byStatus, `· upcoming scored ${trained ? upcoming.length : 0}`);
  console.log(`Visit records ${records.length} · profiles ${profiles.length}`);
  console.log("─────────────────────────────────────");
  console.log(`Admins     ${ADMIN_EMAIL}, admin.lagos@carequeue.local, admin.ibadan@carequeue.local`);
  console.log("Doctors    doctor1.ilorin@carequeue.local … doctor4.ibadan@carequeue.local");
  console.log("Patients   patient1@carequeue.local … patient150@carequeue.local");
  console.log("Admin pw   " + ADMIN_PASSWORD);
  console.log("Doctor pw  " + STAFF_PASSWORD);
  console.log("Patient pw " + PATIENT_PASSWORD);
  console.log("(Made fresh each run unless SEED_*_PASSWORD is set. Not stored.)");
  console.log("─────────────────────────────────────");

  await mongoose.disconnect();
}

seed().catch(async (err) => {
  console.error("Seed failed:", err);
  await mongoose.disconnect().catch(() => {});
  process.exit(1);
});
