import Link from "next/link";
import { Button } from "@/components/ui/button";
import { DataCard, EmptyNote } from "@/components/dashboard/DataCard";

/** Shows the one next step when a page needs a clinic the user does not have yet. */
export default function ClinicGuard({ hasClinic, role, children }: { hasClinic: boolean; role: string; children: React.ReactNode }) {
  if (hasClinic) return <>{children}</>;

  const admin = role === "admin";
  return (
    <DataCard>
      <EmptyNote
        action={
          <Button asChild>
            <Link href={admin ? "/dashboard/clinic" : "/dashboard/settings"}>{admin ? "Create your clinic" : "Choose a clinic"}</Link>
          </Button>
        }
      >
        {admin ? "Create your clinic first. This page fills in once it exists." : "Choose your clinic in Settings first. This page fills in once you have one."}
      </EmptyNote>
    </DataCard>
  );
}
