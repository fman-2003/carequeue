/** Medical record shapes as the /api/ehr routes send them (ids and dates as strings). */

type Named = { _id: string; name: string } | null;

export type Medication = { _id: string; name: string; dosage: string; frequency: string };

export type MedicalProfile = {
  bloodGroup?: string;
  genotype?: string;
  dateOfBirth?: string;
  gender?: string;
  height?: number;
  weight?: number;
  allergies?: string[];
  chronicConditions?: string[];
  currentMedications?: Medication[];
  pastSurgeries?: string[];
  familyHistory?: string[];
  emergencyContact?: { name: string; relationship: string; phone: string };
  insuranceProvider?: string;
  insuranceNumber?: string;
};

export type VisitRecord = {
  _id: string;
  createdAt: string;
  doctorId?: Named;
  clinicId?: Named;
  appointmentId?: { _id: string; date: string; timeSlot: string } | null;
  vitals?: {
    bloodPressure?: string;
    temperature?: number;
    pulseRate?: number;
    respiratoryRate?: number;
    oxygenSaturation?: number;
    weight?: number;
    height?: number;
  };
  chiefComplaint: string;
  diagnosis: string;
  clinicalNotes: string;
  treatmentPlan: string;
  prescriptions?: { medication: string; dosage: string; frequency: string; duration: string; instructions?: string }[];
  labTestsOrdered?: string[];
  followUpDate?: string;
  referral?: string;
};
