"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { getUser, logout } from "@/lib/auth";

type PatientStats = {
  id: string;
  synthetic_id: string;
  preferred_language: string;
  created_at: string;
  stats: {
    sessions: number;
    answers: number;
    documents: number;
    facts: number;
    timeline_events: number;
    needs_review: number;
    verified: number;
  };
};

type AiDraft = {
  draft_id: string;
  patient_id: string;
  synthetic_id: string;
  version: number;
  status: string;
  generated_at: string;
};

type AuditEntry = {
  id: string;
  actor: string;
  action: string;
  patient_id: string | null;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, any>;
  created_at: string;
};

export default function ClinicDashboard() {
  const router = useRouter();
  const [patients, setPatients] = useState<PatientStats[]>([]);
  const [aiQueue, setAiQueue] = useState<AiDraft[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  // RBAC Access Control Guard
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
    if (user.role === "clinician") {
      router.replace("/clinician");
      return;
    }
  }, [router]);

  useEffect(() => {
    (async () => {
      setLoading(true);
      try {
        const [pRes, aRes, lRes] = await Promise.all([
          fetch("/api/v1/patients/stats").then((r) => (r.ok ? r.json() : [])),
          fetch("/api/v1/ai/queue").then((r) => (r.ok ? r.json() : [])),
          fetch("/api/v1/consents/audit?limit=10").then((r) => (r.ok ? r.json() : [])),
        ]);
        setPatients(pRes);
        setAiQueue(aRes);
        setAudit(lRes);
      } catch (e: any) {
        setErr("Could not connect to local clinic API. Make sure run.bat is running.");
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  const totals = useMemo(() => {
    return patients.reduce(
      (acc, p) => ({
        patients: acc.patients + 1,
        documents: acc.documents + (p.stats?.documents || 0),
        events: acc.events + (p.stats?.timeline_events || 0),
        needs_review: acc.needs_review + (p.stats?.needs_review || 0),
      }),
      { patients: 0, documents: 0, events: 0, needs_review: 0 }
    );
  }, [patients]);

  const pendingAi = aiQueue.filter((d) => d.status === "ai_generated");

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        p.synthetic_id.toLowerCase().includes(q) ||
        p.id.toLowerCase().includes(q) ||
        p.preferred_language.toLowerCase().includes(q)
    );
  }, [patients, search]);

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-[#070b18] text-slate-900 dark:text-slate-100 pb-20">
      {/* Ambient background glow */}
      <div
        aria-hidden
        className="pointer-events-none fixed inset-x-0 top-0 h-96 opacity-50 dark:opacity-30"
        style={{
          background:
            "radial-gradient(60% 60% at 50% 0%, rgba(37,99,235,0.15), rgba(79,70,229,0.06), transparent 75%)",
        }}
      />

      {/* Top Clinic Hub Bar */}
      <div className="relative border-b border-slate-200/80 dark:border-slate-800 bg-white/80 dark:bg-slate-900/80 backdrop-blur-md">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 py-4 flex items-center justify-between gap-4 flex-wrap">
          <div className="flex items-center gap-3">
            <span className="w-10 h-10 rounded-2xl bg-gradient-to-br from-blue-600 via-indigo-600 to-purple-600 text-white flex items-center justify-center font-bold text-lg shadow-md shadow-blue-500/25">
              🏥
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900 dark:text-white">
                  MediGraph Clinic Operations Hub
                </h1>
                <span className="px-2 py-0.5 rounded-full text-[10px] font-mono font-bold bg-emerald-50 dark:bg-emerald-950/70 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800 flex items-center gap-1">
                  <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                  Live OPD Active
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Ayushman Bharat Block • Civil Hospital Campus • Local On-Premises Healthcare
              </p>
            </div>
          </div>

          {/* Clinic Admin Status + Sign Out */}
          <div className="flex items-center gap-2">
            <span className="px-3 py-1.5 rounded-xl bg-purple-50 dark:bg-purple-950/60 text-purple-700 dark:text-purple-300 border border-purple-200 dark:border-purple-800 text-xs font-semibold flex items-center gap-1.5">
              <span>🏥</span> Clinic Staff / Operations
            </span>
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-rose-600 hover:border-rose-300 dark:hover:border-rose-800 text-xs font-semibold transition-colors cursor-pointer"
            >
              Sign Out
            </button>
          </div>
        </div>
      </div>

      <div className="relative max-w-7xl mx-auto px-4 sm:px-6 pt-8 space-y-8">
        {/* Error notification if any */}
        {err && (
          <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/40 text-xs font-medium text-rose-800 dark:text-rose-200 flex items-center justify-between gap-4">
            <span>{err}</span>
            <button
              onClick={() => window.location.reload()}
              className="px-3 py-1 rounded-lg bg-rose-600 text-white font-semibold text-xs"
            >
              Retry
            </button>
          </div>
        )}

        {/* Clinic Operations Hub Cards */}
        <section className="grid grid-cols-1 md:grid-cols-3 gap-5">
          {/* Card 1: OPD Active Roster */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3">
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-xl shadow-md shadow-blue-500/20">
                  🏥
                </span>
                <span className="text-xs font-semibold text-blue-600 dark:text-blue-400 flex items-center gap-1">
                  OPD Register 🟢
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                OPD Patient Register
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Active clinic reception registry with verified identities, language preferences, and clinical files.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>{patients.length} Registered Patients</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                100% Local SQLite
              </span>
            </div>
          </div>

          {/* Card 2: Document & OCR Vault */}
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm flex flex-col justify-between">
            <div>
              <div className="flex items-center justify-between pb-3">
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-indigo-500 to-purple-600 text-white flex items-center justify-center text-xl shadow-md shadow-indigo-500/20">
                  📁
                </span>
                <span className="text-xs font-semibold text-indigo-600 dark:text-indigo-400 flex items-center gap-1">
                  OCR Engine 🟢
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                Clinical OCR & Document Vault
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Indexed lab reports, handwritten clinic notes, and past prescriptions scanned with on-prem OCR.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>{totals.documents} Indexed Files</span>
              <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                DPDP Act Compliant
              </span>
            </div>
          </div>

          {/* Card 3: Patient Intake */}
          <Link
            href="/intake"
            className="group rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm hover:border-emerald-500 hover:shadow-lg hover:-translate-y-0.5 transition-all flex flex-col justify-between"
          >
            <div>
              <div className="flex items-center justify-between pb-3">
                <span className="w-12 h-12 rounded-2xl bg-gradient-to-br from-emerald-500 to-teal-600 text-white flex items-center justify-center text-xl shadow-md shadow-emerald-500/20">
                  📋
                </span>
                <span className="text-xs font-semibold text-emerald-600 dark:text-emerald-400 group-hover:translate-x-1 transition-transform flex items-center gap-1">
                  Start Intake →
                </span>
              </div>
              <h2 className="text-lg font-bold text-slate-900 dark:text-white">
                New Patient Intake Flow
              </h2>
              <p className="mt-1 text-xs text-slate-500 leading-relaxed">
                Register new patients using bilingual voice speech recognition, adaptive questions, and rapid OCR document ingestion.
              </p>
            </div>
            <div className="mt-5 pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between text-xs text-slate-500">
              <span>Bilingual Speech VAD</span>
              <span className="font-semibold text-blue-600 dark:text-blue-400">
                100% Local Inference
              </span>
            </div>
          </Link>
        </section>

        {/* Operational Statistics Strip */}
        <section className="grid grid-cols-2 lg:grid-cols-4 gap-4">
          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Total OPD Volume
            </span>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {totals.patients} <span className="text-xs font-normal text-slate-500">Patients</span>
            </div>
            <p className="mt-1 text-[11px] text-emerald-600 dark:text-emerald-400 font-medium">
              Registered in local database
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              AI Summaries Pending
            </span>
            <div className="mt-2 text-2xl font-bold text-purple-600 dark:text-purple-400">
              {pendingAi.length} <span className="text-xs font-normal text-slate-500">Awaiting Sign-off</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-medium">
              In Doctor Review Queue
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Clinical Documents Indexed
            </span>
            <div className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
              {totals.documents} <span className="text-xs font-normal text-slate-500">Lab & Rx files</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-medium">
              OCR text extracted locally
            </p>
          </div>

          <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm">
            <span className="text-xs font-semibold text-slate-400 uppercase tracking-wider block">
              Data Sovereignty
            </span>
            <div className="mt-2 text-2xl font-bold text-emerald-600 dark:text-emerald-400">
              100% <span className="text-xs font-normal text-slate-500">On-Premises</span>
            </div>
            <p className="mt-1 text-[11px] text-slate-500 font-medium">
              DPDP Act 2023 Compliant
            </p>
          </div>
        </section>

        {/* 2-Column Section: Patient Directory & Clinical Audit Trail */}
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
          {/* Left Column (2 Cols): Patient Directory with Dual Switcher Links */}
          <div className="lg:col-span-2 space-y-4">
            <div className="flex items-center justify-between gap-4 flex-wrap">
              <div>
                <h2 className="text-base font-bold text-slate-900 dark:text-white">
                  Patient Records Directory
                </h2>
                <p className="text-xs text-slate-500">
                  Registered OPD roster, verification status, and clinical document downloads.
                </p>
              </div>

              <div className="relative">
                <input
                  type="text"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  placeholder="Filter by ID (e.g. SYN-0001)..."
                  className="w-56 pl-3 pr-3 py-1.5 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-1 focus:ring-blue-500"
                />
              </div>
            </div>

            {loading ? (
              <div className="py-16 text-center text-slate-400 text-xs flex items-center justify-center gap-2">
                <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
                Loading patient records...
              </div>
            ) : filteredPatients.length === 0 ? (
              <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-10 text-center text-slate-400 text-xs">
                No patients matched your search.
              </div>
            ) : (
              <div className="space-y-2.5">
                {filteredPatients.map((p) => (
                  <div
                    key={p.id}
                    className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-4 shadow-sm hover:border-slate-300 dark:hover:border-slate-700 transition-colors flex items-center justify-between gap-4 flex-wrap"
                  >
                    <div className="flex items-center gap-3">
                      <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-blue-500 to-indigo-600 text-white flex items-center justify-center text-xs font-bold shadow-sm">
                        {p.synthetic_id.slice(-2)}
                      </div>
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="font-bold text-sm text-slate-900 dark:text-white">
                            {p.synthetic_id}
                          </span>
                          <span className="text-[10px] uppercase font-mono px-1.5 py-0.5 rounded bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-400 font-semibold">
                            {p.preferred_language}
                          </span>
                        </div>
                        <div className="text-[11px] text-slate-400 mt-0.5 flex items-center gap-2">
                          <span>ID: {p.id.slice(0, 8)}...</span>
                          <span>•</span>
                          <span>{p.stats?.timeline_events || 0} Events</span>
                          <span>•</span>
                          <span>{p.stats?.documents || 0} Docs</span>
                        </div>
                      </div>
                    </div>

                    {/* Clinic Action Buttons (Rx PDF & Discharge Summary PDF) */}
                    <div className="flex items-center gap-2">
                      <a
                        href={`/api/v1/summary/${p.id}/pdf`}
                        target="_blank"
                        rel="noreferrer"
                        className="px-3 py-1.5 rounded-xl bg-blue-50 dark:bg-blue-950/60 hover:bg-blue-100 dark:hover:bg-blue-900 border border-blue-200 dark:border-blue-900 text-blue-700 dark:text-blue-300 text-xs font-semibold transition-colors flex items-center gap-1"
                        title="Download Discharge & Clinical Summary PDF"
                      >
                        <span>📋</span> Summary PDF
                      </a>

                      <a
                        href={`/api/v1/patients/${p.id}/prescription/pdf`}
                        download
                        className="px-3 py-1.5 rounded-xl bg-emerald-50 dark:bg-emerald-950/60 hover:bg-emerald-100 dark:hover:bg-emerald-900 border border-emerald-200 dark:border-emerald-900 text-emerald-700 dark:text-emerald-300 text-xs font-semibold transition-colors flex items-center gap-1"
                        title="Download Prescription PDF"
                      >
                        <span>📄</span> Rx PDF
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Right Column: System Status & Audit Stream */}
          <div className="space-y-6">
            {/* System Status Panel */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-4">
              <h3 className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>⚙️</span> Clinical Engine Status
              </h3>
              <div className="space-y-2.5 text-xs">
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Database Engine</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    SQLite (Local medigraph.db) 🟢
                  </span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Document OCR Engine</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Tesseract + Fast Parser 🟢
                  </span>
                </div>
                <div className="flex items-center justify-between pb-2 border-b border-slate-100 dark:border-slate-800">
                  <span className="text-slate-500">Prescription Engine</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    ReportLab QR Verified 🟢
                  </span>
                </div>
                <div className="flex items-center justify-between">
                  <span className="text-slate-500">Speech & Voice VAD</span>
                  <span className="font-semibold text-emerald-600 dark:text-emerald-400">
                    Silero + Local Fallback 🟢
                  </span>
                </div>
              </div>
            </div>

            {/* Recent Audit Log Stream */}
            <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm space-y-3">
              <div className="flex items-center justify-between">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">
                  Recent Activity Trail
                </h3>
                <Link
                  href="/admin/audit"
                  className="text-xs text-blue-600 dark:text-blue-400 font-semibold hover:underline"
                >
                  Full Log →
                </Link>
              </div>

              {audit.length === 0 ? (
                <p className="text-xs text-slate-400">No actions recorded yet.</p>
              ) : (
                <div className="space-y-2 text-xs">
                  {audit.slice(0, 5).map((a) => (
                    <div
                      key={a.id}
                      className="p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 flex items-start gap-2"
                    >
                      <span className="font-mono text-blue-500 font-bold">•</span>
                      <div className="flex-1 min-w-0">
                        <div className="font-semibold text-slate-800 dark:text-slate-200 truncate">
                          {a.action}
                        </div>
                        <div className="text-[10px] text-slate-400">
                          {a.actor} • {new Date(a.created_at).toLocaleTimeString()}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      </div>
    </main>
  );
}

