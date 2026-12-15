"use client";
import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import PatientPortalDashboard from "./[patientId]/page";
import { getUser } from "@/lib/auth";

export default function PatientPortalEntryPage() {
  const router = useRouter();
  const [allowDashboard, setAllowDashboard] = useState(false);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role !== "patient") {
      router.replace("/clinician");
      return;
    }
    if (user.patient_id) {
      router.replace(`/patient/${user.patient_id}`);
      return;
    }
    setAllowDashboard(true);
  }, [router]);

  if (!allowDashboard) {
    return (
      <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500 text-sm">
          <span className="w-5 h-5 rounded-full border-2 border-slate-300 border-t-blue-500 animate-spin" />
          Opening your health portal...
        </div>
      </main>
    );
  }

  return <PatientPortalDashboard />;
}
