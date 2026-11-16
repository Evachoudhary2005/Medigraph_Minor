"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PrescriptionModal from "@/components/PrescriptionModal";
import { getUser } from "@/lib/auth";

export type ClinicianTab = "overview" | "summary" | "timeline" | "documents" | "orchestrate";

export interface ClinicianHeaderProps {
  patientId: string;
  syntheticId?: string;
  preferredLanguage?: string;
  createdAt?: string;
  gender?: string;
  activeTab: ClinicianTab;
  knownPatients?: Array<{ id: string; synthetic_id: string }>;
  documentCount?: number;
  onOpenRxModal?: () => void;
  onGenerateAi?: () => void;
  generatingAi?: boolean;
  onSwitchPatient?: (patientId: string) => void;
  onToggleDirectory?: () => void;
  viewMode?: "chart" | "directory";
}

const DEFAULT_KNOWN_PATIENTS = [
  { id: "26ed229d-66cb-46bd-afe5-6899eec6f1a0", synthetic_id: "SYN-0001" },
  { id: "4d47bedd-7f8f-46fe-88c0-c7d4bd638ffb", synthetic_id: "SYN-069" },
  { id: "bc6b9a6e-d41d-493a-b2cd-8a15eca38e38", synthetic_id: "SYN-BC6B" },
  { id: "syn-098", synthetic_id: "SYN-098" },
  { id: "syn-435", synthetic_id: "SYN-435" },
  { id: "syn-091", synthetic_id: "SYN-091" },
  { id: "syn-100", synthetic_id: "SYN-100" },
  { id: "syn-092", synthetic_id: "SYN-092" },
  { id: "syn-072", synthetic_id: "SYN-072" },
];

export default function ClinicianHeader({
  patientId,
  syntheticId,
  preferredLanguage = "en",
  createdAt,
  gender = "male",
  activeTab,
  knownPatients: passedPatients,
  documentCount: passedDocCount,
  onOpenRxModal,
  onGenerateAi,
  generatingAi = false,
  onSwitchPatient,
  onToggleDirectory,
  viewMode = "chart",
}: ClinicianHeaderProps) {
  const router = useRouter();
  const [internalPatients, setInternalPatients] = useState<Array<{ id: string; synthetic_id: string }>>(
    passedPatients && passedPatients.length > 0 ? passedPatients : DEFAULT_KNOWN_PATIENTS
  );
  const [internalDocCount, setInternalDocCount] = useState<number | null>(
    passedDocCount !== undefined ? passedDocCount : null
  );
  const [internalPatientData, setInternalPatientData] = useState<{
    synthetic_id?: string;
    preferred_language?: string;
    created_at?: string;
    gender?: string;
  } | null>(null);

  const [localRxModalOpen, setLocalRxModalOpen] = useState(false);
  const [localGenerating, setLocalGenerating] = useState(false);
  const [aiStatusMsg, setAiStatusMsg] = useState<string | null>(null);

  // RBAC Access Control Guard for Doctor Cockpit
  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role === "patient") {
      router.replace(user.patient_id ? `/patient/${user.patient_id}` : "/patient");
      return;
    }
    if (user.role === "admin") {
      router.replace("/clinic");
      return;
    }
  }, [router]);

  // Fetch patient info & document count if not provided
  useEffect(() => {
    let isMounted = true;

    async function loadExtraInfo() {
      if (!patientId) return;

      // Fetch patients list if not passed
      if (!passedPatients || passedPatients.length === 0) {
        try {
          const res = await fetch("/api/v1/patients");
          if (res.ok) {
            const data = await res.json();
            if (isMounted && Array.isArray(data) && data.length > 0) {
              setInternalPatients(
                data.map((p: any) => ({
                  id: p.id,
                  synthetic_id: p.synthetic_id || (p.id ? `SYN-${p.id.slice(0, 4).toUpperCase()}` : "PATIENT"),
                }))
              );
            }
          }
        } catch {
          // ignore network err
        }
      }

      // Fetch document count if not provided
      if (passedDocCount === undefined) {
        try {
          const dRes = await fetch(`/api/v1/documents?patient_id=${encodeURIComponent(patientId)}`);
          if (dRes.ok) {
            const docs = await dRes.json();
            if (isMounted && Array.isArray(docs)) {
              setInternalDocCount(docs.length);
            }
          }
        } catch {
          // ignore
        }
      }

      // Fetch patient details if syntheticId is missing
      if (!syntheticId) {
        try {
          const pRes = await fetch(`/api/v1/patients/${encodeURIComponent(patientId)}`);
          if (pRes.ok) {
            const pData = await pRes.json();
            if (isMounted && pData) {
              setInternalPatientData({
                synthetic_id: pData.synthetic_id,
                preferred_language: pData.preferred_language,
                created_at: pData.created_at,
                gender: pData.demographics?.gender || "male",
              });
            }
          }
        } catch {
          // ignore
        }
      }
    }

    loadExtraInfo();
    return () => {
      isMounted = false;
    };
  }, [patientId, passedPatients, passedDocCount, syntheticId]);

  // Clean, canonical synthetic ID formatting (e.g. SYN-069)
  let rawSyn = syntheticId || internalPatientData?.synthetic_id || "";
  if (!rawSyn && patientId) {
    rawSyn = patientId.startsWith("SYN-") ? patientId : `SYN-${patientId.slice(0, 4).toUpperCase()}`;
  }
  const synNumMatch = rawSyn.toUpperCase().trim().match(/^SYN-0*(\d+)$/);
  const displaySyntheticId = synNumMatch ? `SYN-${synNumMatch[1].padStart(3, "0")}` : (rawSyn || "PATIENT");

  const displayLang = (preferredLanguage || internalPatientData?.preferred_language || "en").toUpperCase();
  const displayCreatedAt = createdAt || internalPatientData?.created_at || new Date().toISOString();
  const displayGender = gender || internalPatientData?.gender || "male";
  const displayDocCount = passedDocCount !== undefined ? passedDocCount : internalDocCount;

  // Deduplicate patient list (handles SYN-69 and SYN-069 aliases)
  const uniquePatients = useMemo(() => {
    const seen = new Set<string>();
    const result: Array<{ id: string; synthetic_id: string }> = [];

    for (const p of internalPatients) {
      if (!p || !p.id) continue;
      const raw = (p.synthetic_id || "").toUpperCase().trim();
      const m = raw.match(/^SYN-0*(\d+)$/);
      const normKey = m ? `SYN-${m[1]}` : (raw || p.id);

      if (seen.has(normKey) || seen.has(p.id)) continue;
      seen.add(normKey);
      seen.add(p.id);

      result.push({
        id: p.id,
        synthetic_id: m ? `SYN-${m[1].padStart(3, "0")}` : (p.synthetic_id || "PATIENT"),
      });
    }
    return result;
  }, [internalPatients]);

  // Handle patient switch
  function handleSelectPatient(target: { id: string; synthetic_id: string }) {
    const targetIdentifier = target.synthetic_id || target.id;
    if (onSwitchPatient) {
      onSwitchPatient(targetIdentifier);
    } else {
      const destination =
        activeTab === "overview"
          ? `/clinician/${targetIdentifier}`
          : `/clinician/${targetIdentifier}/${activeTab}`;
      router.push(destination);
    }
  }

  // Handle trigger AI Generation
  async function triggerAiGeneration() {
    if (onGenerateAi) {
      onGenerateAi();
      return;
    }
    setLocalGenerating(true);
    setAiStatusMsg(null);
    try {
      const res = await fetch("/api/v1/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: patientId }),
      });
      if (!res.ok) throw new Error(await res.text());
      const data = await res.json();
      setAiStatusMsg(`AI Note v${data.version || "1.0"} generated!`);
      if (activeTab === "summary") {
        window.location.reload();
      } else {
        router.push(`/clinician/${patientId}/summary`);
      }
    } catch (err: any) {
      setAiStatusMsg(`AI generation failed: ${err?.message || String(err)}`);
    } finally {
      setLocalGenerating(false);
    }
  }

  const isGenerating = generatingAi || localGenerating;

  return (
    <>
      <header className="bg-white/95 dark:bg-slate-900/95 backdrop-blur-md border-b border-slate-200/90 dark:border-slate-800 shadow-xs sticky top-0 z-30 transition-all">
        <div className="max-w-7xl mx-auto px-4 sm:px-6">
          
          {/* TIER 1: Identity & Quick Actions Bar (Compact & Sleek) */}
          <div className="py-2.5 flex flex-col md:flex-row md:items-center justify-between gap-3 border-b border-slate-100 dark:border-slate-800/80">
            {/* Left: Patient Avatar & Demographics */}
            <div className="flex items-center gap-2.5">
              <Link
                href="/clinician"
                title="Back to Doctor Cockpit"
                className="h-8 w-8 rounded-lg border border-slate-200 dark:border-slate-800 text-slate-500 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800 flex items-center justify-center transition-colors shadow-2xs shrink-0"
              >
                <svg className="w-4 h-4" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round">
                  <line x1="19" y1="12" x2="5" y2="12" />
                  <polyline points="12 19 5 12 12 5" />
                </svg>
              </Link>

              <div className="flex items-center gap-2 flex-wrap">
                <span className="text-lg font-black tracking-tight text-slate-900 dark:text-white">
                  {displaySyntheticId}
                </span>

                <span className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full text-[11px] font-semibold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 shrink-0">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  DPDP Consent Active
                </span>

                <span className="px-1.5 py-0.5 rounded text-[10px] font-mono font-bold bg-slate-100 dark:bg-slate-800 text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700">
                  {displayLang}
                </span>

                <div className="hidden sm:flex items-center gap-2 text-xs text-slate-400 dark:text-slate-500 pl-1">
                  <span>•</span>
                  <span className="font-mono text-[11px] text-slate-500 dark:text-slate-400">
                    ID: {patientId.slice(0, 8)}
                  </span>
                  <span>•</span>
                  <span>
                    Reg: <strong className="text-slate-700 dark:text-slate-300 font-medium">{new Date(displayCreatedAt).toLocaleDateString()}</strong>
                  </span>
                  <span>•</span>
                  <span className="capitalize text-slate-700 dark:text-slate-300 font-medium">
                    {displayGender}
                  </span>
                </div>

                {aiStatusMsg && (
                  <span className="px-2 py-0.5 rounded bg-blue-50 dark:bg-blue-950 text-blue-700 dark:text-blue-300 text-[10px] font-semibold border border-blue-200 dark:border-blue-800">
                    {aiStatusMsg}
                  </span>
                )}
              </div>
            </div>

            {/* Right: Quick Action Controls */}
            <div className="flex items-center gap-1.5 flex-wrap">
              <a
                href={`/api/v1/summary/${patientId}/pdf`}
                download
                className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 hover:bg-slate-50 dark:hover:bg-slate-700 text-xs font-semibold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 shadow-2xs transition-all"
              >
                <svg className="w-3 h-3 text-emerald-600" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                  <path d="M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4" />
                  <polyline points="7 10 12 15 17 10" />
                  <line x1="12" y1="15" x2="12" y2="3" />
                </svg>
                <span>PDF Note</span>
              </a>

              <button
                type="button"
                onClick={() => {
                  if (onOpenRxModal) {
                    onOpenRxModal();
                  } else {
                    setLocalRxModalOpen(true);
                  }
                }}
                className="h-7 px-3 rounded-lg bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700 text-white text-xs font-semibold inline-flex items-center gap-1 shadow-xs shadow-blue-500/20 transition-all cursor-pointer"
              >
                <span className="font-bold">℞</span>
                <span>Official Rx</span>
              </button>

              <button
                type="button"
                onClick={triggerAiGeneration}
                disabled={isGenerating}
                className="h-7 px-3 rounded-lg bg-blue-600 hover:bg-blue-700 disabled:opacity-50 text-xs font-semibold text-white inline-flex items-center gap-1 shadow-xs shadow-blue-500/20 transition-all cursor-pointer"
              >
                {isGenerating ? (
                  <>
                    <span className="w-3 h-3 border-2 border-white border-t-transparent rounded-full animate-spin" />
                    <span>Generating...</span>
                  </>
                ) : (
                  <>
                    <svg className="w-3 h-3" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                      <polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2" />
                    </svg>
                    <span>Run AI Note</span>
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={() => {
                  import("@/lib/auth").then((m) => m.logout());
                }}
                className="h-7 px-2.5 rounded-lg border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 text-xs font-medium transition-colors cursor-pointer"
                title="Sign out of Doctor Cockpit"
              >
                Logout
              </button>
            </div>
          </div>

          {/* TIER 2: Navigation Tabs & Compact Clinical Vitals */}
          <div className="py-2 flex flex-col xl:flex-row xl:items-center justify-between gap-3">
            {/* Left: Clean Navigation Tabs */}
            <nav className="flex items-center gap-1.5 text-xs font-semibold overflow-x-auto scrollbar-none">
              <Link
                href={`/clinician/${patientId}`}
                className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-all ${
                  activeTab === "overview"
                    ? "bg-blue-600 text-white font-bold shadow-xs shadow-blue-500/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>🏥</span>
                <span>360 Overview</span>
              </Link>

              <Link
                href={`/clinician/${patientId}/summary`}
                className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-all ${
                  activeTab === "summary"
                    ? "bg-blue-600 text-white font-bold shadow-xs shadow-blue-500/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>📝</span>
                <span>Clinical Summary & CDS</span>
              </Link>

              <Link
                href={`/clinician/${patientId}/timeline`}
                className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-all ${
                  activeTab === "timeline"
                    ? "bg-blue-600 text-white font-bold shadow-xs shadow-blue-500/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>⏱️</span>
                <span>Patient Timeline</span>
              </Link>

              <Link
                href={`/clinician/${patientId}/documents`}
                className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-all ${
                  activeTab === "documents"
                    ? "bg-blue-600 text-white font-bold shadow-xs shadow-blue-500/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>📄</span>
                <span>
                  Document OCR Review{" "}
                  {displayDocCount !== null && displayDocCount !== undefined ? `(${displayDocCount})` : ""}
                </span>
              </Link>

              <Link
                href={`/clinician/${patientId}/orchestrate`}
                className={`h-7 px-3 rounded-lg inline-flex items-center gap-1.5 shrink-0 transition-all ${
                  activeTab === "orchestrate"
                    ? "bg-blue-600 text-white font-bold shadow-xs shadow-blue-500/20"
                    : "text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white hover:bg-slate-100 dark:hover:bg-slate-800"
                }`}
              >
                <span>⚡</span>
                <span>Pipeline Orchestrator</span>
              </Link>
            </nav>

            {/* Right: Biomarkers Ribbon & Patient Queue Link */}
            <div className="flex items-center gap-2 flex-wrap text-xs">
              <div className="h-6 px-2.5 rounded-md bg-blue-50/80 dark:bg-blue-950/40 border border-blue-200/80 dark:border-blue-900/60 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 text-[11px] font-medium">
                <span>🩸</span>
                <span className="text-slate-500 dark:text-slate-400 font-semibold text-[10px]">BP:</span>
                <strong className="text-blue-700 dark:text-blue-300 font-bold">120/80</strong>
                <span className="text-[10px] text-slate-400">mmHg</span>
              </div>

              <div className="h-6 px-2.5 rounded-md bg-emerald-50/80 dark:bg-emerald-950/40 border border-emerald-200/80 dark:border-emerald-900/60 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 text-[11px] font-medium">
                <span>❤️</span>
                <span className="text-slate-500 dark:text-slate-400 font-semibold text-[10px]">Pulse:</span>
                <strong className="text-emerald-700 dark:text-emerald-300 font-bold">76</strong>
                <span className="text-[10px] text-slate-400">bpm</span>
              </div>

              <div className="h-6 px-2.5 rounded-md bg-amber-50/80 dark:bg-amber-950/40 border border-amber-200/80 dark:border-amber-900/60 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 text-[11px] font-medium">
                <span>🍬</span>
                <span className="text-slate-500 dark:text-slate-400 font-semibold text-[10px]">Glucose:</span>
                <strong className="text-amber-700 dark:text-amber-300 font-bold">108</strong>
                <span className="text-[10px] text-slate-400">mg/dL</span>
              </div>

              <div className="h-6 px-2.5 rounded-md bg-purple-50/80 dark:bg-purple-950/40 border border-purple-200/80 dark:border-purple-900/60 flex items-center gap-1.5 text-slate-700 dark:text-slate-200 text-[11px] font-medium">
                <span>🛡️</span>
                <span className="text-slate-500 dark:text-slate-400 font-semibold text-[10px]">Allergies:</span>
                <strong className="text-purple-700 dark:text-purple-300 font-bold">NKDA</strong>
              </div>

              <button
                type="button"
                onClick={() => {
                  if (onToggleDirectory) {
                    onToggleDirectory();
                  } else {
                    router.push("/clinician");
                  }
                }}
                className="h-6 px-2.5 rounded-md text-[11px] font-semibold bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300 hover:bg-slate-200 dark:hover:bg-slate-700 border border-slate-200 dark:border-slate-700 transition-colors inline-flex items-center gap-1 cursor-pointer"
                title="View All Patients OPD Queue"
              >
                <span>📋</span>
                <span>{viewMode === "chart" ? `All Patients (${uniquePatients.length})` : "Active Chart"}</span>
              </button>
            </div>
          </div>
        </div>
      </header>

      {/* Internal Prescription Modal if trigger was local */}
      <PrescriptionModal
        patientId={patientId}
        isOpen={localRxModalOpen}
        onClose={() => setLocalRxModalOpen(false)}
        onPrescriptionSaved={() => window.location.reload()}
      />
    </>
  );
}
