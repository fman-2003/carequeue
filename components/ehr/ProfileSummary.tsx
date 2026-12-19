import { formatDay } from "@/lib/utils/time";
import type { MedicalProfile } from "./types";

/*
 * A patient's health profile, read-only. Used in the doctor's patient chart.
 * Allergies come first and in red: the one thing a doctor must not miss.
 * `medicines` replaces the read-only medicine list (the chart passes its
 * editor), and shows even before the patient has filled in a profile.
 */

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section>
      <h3 className="mb-2 font-sans text-xs font-medium uppercase tracking-wide text-muted-foreground">{title}</h3>
      {children}
    </section>
  );
}

function Chips({ items, className }: { items: string[]; className: string }) {
  return (
    <ul className="flex flex-wrap gap-1.5">
      {items.map((item) => (
        <li key={item} className={`rounded-full px-2.5 py-1 text-xs ${className}`}>
          {item}
        </li>
      ))}
    </ul>
  );
}

export function ProfileSummary({ profile, medicines }: { profile: MedicalProfile | null; medicines?: React.ReactNode }) {
  const medicineSection = medicines ? (
    <Section title="Current medicines">{medicines}</Section>
  ) : (
    !!profile?.currentMedications?.length && (
      <Section title="Current medicines">
        <ul className="divide-y divide-border rounded-lg border border-border">
          {profile.currentMedications.map((m) => (
            <li key={m._id} className="flex flex-wrap justify-between gap-2 px-3 py-2">
              <span className="font-medium">{m.name}</span>
              <span className="text-muted-foreground">
                {m.dosage} · {m.frequency}
              </span>
            </li>
          ))}
        </ul>
      </Section>
    )
  );

  if (!profile) {
    return (
      <div className="space-y-5 text-sm">
        <p className="text-muted-foreground">This patient has not filled in their health profile yet.</p>
        {medicineSection}
      </div>
    );
  }

  const facts = [
    ["Blood group", profile.bloodGroup],
    ["Genotype", profile.genotype],
    ["Sex", profile.gender],
    ["Born", profile.dateOfBirth ? formatDay(profile.dateOfBirth) : undefined],
    ["Height", profile.height ? `${profile.height} cm` : undefined],
    ["Weight", profile.weight ? `${profile.weight} kg` : undefined],
  ] as const;

  return (
    <div className="space-y-5 text-sm">
      <Section title="Allergies">
        {profile.allergies?.length ? (
          <Chips items={profile.allergies} className="bg-error-light font-medium text-error-text" />
        ) : (
          <p className="text-muted-foreground">None recorded</p>
        )}
      </Section>

      <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
        {facts.map(([label, value]) => (
          <div key={label} className="rounded-lg bg-muted/60 px-3 py-2">
            <dt className="text-xs text-muted-foreground">{label}</dt>
            <dd className="mt-0.5 font-medium capitalize">{value || "–"}</dd>
          </div>
        ))}
      </dl>

      {!!profile.chronicConditions?.length && (
        <Section title="Long-term conditions">
          <Chips items={profile.chronicConditions} className="bg-warning-light text-warning-text" />
        </Section>
      )}

      {medicineSection}

      {!!profile.pastSurgeries?.length && (
        <Section title="Past surgeries">
          <Chips items={profile.pastSurgeries} className="bg-secondary text-secondary-foreground" />
        </Section>
      )}

      {!!profile.familyHistory?.length && (
        <Section title="Family history">
          <Chips items={profile.familyHistory} className="bg-secondary text-secondary-foreground" />
        </Section>
      )}

      {(profile.emergencyContact?.name || profile.insuranceProvider) && (
        <div className="grid gap-4 sm:grid-cols-2">
          {profile.emergencyContact?.name && (
            <Section title="Emergency contact">
              <p className="font-medium">{profile.emergencyContact.name}</p>
              <p className="text-muted-foreground">
                {profile.emergencyContact.relationship} · {profile.emergencyContact.phone}
              </p>
            </Section>
          )}
          {profile.insuranceProvider && (
            <Section title="Insurance">
              <p className="font-medium">{profile.insuranceProvider}</p>
              {profile.insuranceNumber && <p className="font-mono text-muted-foreground">{profile.insuranceNumber}</p>}
            </Section>
          )}
        </div>
      )}
    </div>
  );
}
