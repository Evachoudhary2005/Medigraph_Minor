"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import ClinicianHeader from "@/components/ClinicianHeader";

type DocumentItem = {
  id: string;
  filename: string;
  document_type: string;
  language: string;
  size_bytes: number;
  uploaded_at: string;
  page_count?: number;
  needs_review: boolean;
  verified_confidence?: number;
};

type PatientInfo = {
  id: string;
  synthetic_id: string;
  preferred_language: string;
  created_at: string;
};

export default function PatientDocumentsPage() {
  const router = useRouter();
  const routeParams = useParams<{ patientId: string }>();
  const patientId = routeParams?.patientId || "";

  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Upload state
  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
  const [docType, setDocType] = useState("prescription");
  const [docLang, setDocLang] = useState("en");

  async function loadData() {
    if (!patientId) return;
    setLoading(true);
    setErr(null);
    try {
      const [pRes, dRes] = await Promise.all([
        fetch(`/api/v1/patients/${encodeURIComponent(patientId)}`),
        fetch(`/api/v1/documents?patient_id=${encodeURIComponent(patientId)}`),
      ]);

      if (pRes.ok) setPatient(await pRes.json());
      if (dRes.ok) setDocuments(await dRes.json());
    } catch (e: any) {
      setErr(e?.message || "Failed to load documents");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
  }, [patientId]);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file || !patientId) return;

    setUploading(true);
    setUploadSuccess(null);
    setErr(null);

    try {
      const formData = new FormData();
      formData.append("file", file);
      formData.append("patient_id", patient?.id || patientId);
      formData.append("language", docLang);

      const res = await fetch("/api/v1/documents/upload", {
        method: "POST",
        body: formData,
      });

      if (!res.ok) {
        const text = await res.text();
        throw new Error(text || "Upload failed");
      }

      const resJson = await res.json();
      setUploadSuccess(`Document "${file.name}" uploaded and OCR parsed successfully!`);
      await loadData();
    } catch (err: any) {
      setErr(`Upload error: ${err?.message}`);
    } finally {
      setUploading(false);
    }
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 pb-20">
      <ClinicianHeader
        patientId={patientId}
        syntheticId={patient?.synthetic_id}
        preferredLanguage={patient?.preferred_language}
        createdAt={patient?.created_at}
        activeTab="documents"
        documentCount={documents.length}
      />

      <div className="max-w-6xl mx-auto px-4 sm:px-6 pt-6 space-y-6">
        {/* Feedback banners */}
        {uploadSuccess && (
          <div className="p-4 rounded-2xl border border-emerald-300 dark:border-emerald-800 bg-emerald-50 dark:bg-emerald-950/60 text-sm font-medium text-emerald-800 dark:text-emerald-200">
            {uploadSuccess}
          </div>
        )}

        {err && (
          <div className="p-4 rounded-2xl border border-rose-200 dark:border-rose-900 bg-rose-50 dark:bg-rose-950/60 text-sm font-medium text-rose-800 dark:text-rose-200">
            {err}
          </div>
        )}

        {/* Upload & Ingestion Dropzone Card */}
        <section className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-6 shadow-sm">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-slate-100 dark:border-slate-800">
            <div>
              <h2 className="text-base font-bold text-slate-900 dark:text-white flex items-center gap-2">
                <span>📤</span> Ingest New Clinical Document / Prescription
              </h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Upload image (JPEG/PNG) or PDF. Rapid OCR and automated entity extraction are run locally on-premises.
              </p>
            </div>

            <div className="flex items-center gap-2">
              <select
                value={docLang}
                onChange={(e) => setDocLang(e.target.value)}
                className="text-xs font-semibold rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-1.5 text-slate-800 dark:text-slate-200 focus:outline-none"
              >
                <option value="en">English OCR</option>
                <option value="hi">हिन्दी (Devanagari OCR)</option>
              </select>
            </div>
          </div>

          <div className="mt-5">
            <label className="flex flex-col items-center justify-center p-8 border-2 border-dashed border-slate-200 dark:border-slate-700 hover:border-blue-500 dark:hover:border-blue-500 rounded-2xl cursor-pointer bg-slate-50/50 dark:bg-slate-950/30 transition-colors text-center group">
              <span className="text-3xl mb-2 group-hover:scale-110 transition-transform">📄</span>
              <span className="text-xs font-bold text-slate-800 dark:text-slate-200">
                {uploading ? "Extracting OCR text & normalizing..." : "Click or drag medical record / lab report here"}
              </span>
              <span className="text-[11px] text-slate-400 mt-1">
                Supports PDF, JPG, PNG, WEBP (Max 25MB)
              </span>
              <input
                type="file"
                accept="image/png,image/jpeg,image/webp,application/pdf"
                disabled={uploading}
                onChange={handleFileUpload}
                className="hidden"
              />
            </label>
          </div>
        </section>

        {/* Existing Documents Grid */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-sm font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              Processed Documents ({documents.length})
            </h2>
            <span className="text-xs text-slate-400">
              Click any document to inspect OCR bounding boxes and verify text
            </span>
          </div>

          {loading ? (
            <div className="flex items-center justify-center py-16 text-slate-400 gap-3 text-sm">
              <span className="w-4 h-4 border-2 border-blue-500 border-t-transparent rounded-full animate-spin" />
              Loading clinical documents...
            </div>
          ) : documents.length === 0 ? (
            <div className="rounded-3xl border border-dashed border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-12 text-center text-slate-400">
              <span className="text-3xl block mb-2">📁</span>
              <p className="text-sm font-medium text-slate-600 dark:text-slate-400">
                No clinical documents uploaded for this patient yet.
              </p>
              <p className="text-xs mt-1 text-slate-500">
                Use the ingestion box above to upload prescriptions or lab reports.
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {documents.map((d) => {
                const confPercent = d.verified_confidence
                  ? Math.round(d.verified_confidence * 100)
                  : 85;

                return (
                  <div
                    key={d.id}
                    className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-5 shadow-sm space-y-4 hover:border-blue-400 transition-colors flex flex-col justify-between"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex items-center gap-3">
                          <span className="w-10 h-10 rounded-2xl bg-blue-50 dark:bg-blue-950/60 text-blue-600 dark:text-blue-400 flex items-center justify-center font-bold text-lg">
                            📄
                          </span>
                          <div>
                            <h3 className="text-sm font-bold text-slate-900 dark:text-white truncate max-w-[220px]">
                              {d.filename}
                            </h3>
                            <p className="text-[11px] text-slate-400">
                              Uploaded {new Date(d.uploaded_at).toLocaleDateString()} • {(d.size_bytes / 1024).toFixed(1)} KB
                            </p>
                          </div>
                        </div>

                        {d.needs_review ? (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-amber-50 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300 border border-amber-200 dark:border-amber-900">
                            Needs Review
                          </span>
                        ) : (
                          <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold uppercase tracking-wider bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-900">
                            Verified
                          </span>
                        )}
                      </div>

                      {/* OCR Confidence bar */}
                      <div className="mt-4 space-y-1">
                        <div className="flex items-center justify-between text-xs">
                          <span className="text-slate-500 text-[11px]">OCR Confidence:</span>
                          <span className="font-mono font-bold text-slate-800 dark:text-slate-200 text-[11px]">
                            {confPercent}%
                          </span>
                        </div>
                        <div className="w-full h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              confPercent >= 80 ? "bg-emerald-500" : confPercent >= 60 ? "bg-amber-500" : "bg-rose-500"
                            }`}
                            style={{ width: `${confPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="flex items-center justify-between gap-3 pt-3 border-t border-slate-100 dark:border-slate-800 text-xs">
                      <span className="text-[11px] text-slate-400 uppercase font-mono">
                        {d.document_type || "Prescription"}
                      </span>
                      <Link
                        href={`/clinician/${patientId}/documents/${d.id}`}
                        className="inline-flex items-center gap-1 font-semibold text-blue-600 dark:text-blue-400 hover:underline"
                      >
                        Inspect OCR Bounding Boxes →
                      </Link>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </section>
      </div>
    </main>
  );
}

