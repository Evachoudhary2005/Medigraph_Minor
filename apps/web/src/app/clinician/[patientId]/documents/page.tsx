"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import ClinicianHeader from "@/components/ClinicianHeader";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui";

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
  const routeParams = useParams<{ patientId: string }>();
  const patientId = routeParams?.patientId || "";

  const [patient, setPatient] = useState<PatientInfo | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  const [uploading, setUploading] = useState(false);
  const [uploadSuccess, setUploadSuccess] = useState<string | null>(null);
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
      if (!res.ok) throw new Error((await res.text()) || "Upload failed");
      await res.json();
      setUploadSuccess(`"${file.name}" uploaded and OCR processed.`);
      await loadData();
    } catch (err: any) {
      setErr(`Upload error: ${err?.message}`);
    } finally {
      setUploading(false);
    }
  }

  return (
    <ClinicalShell active="patients">
      <ClinicianHeader
        patientId={patient?.id || patientId}
        syntheticId={patient?.synthetic_id}
        preferredLanguage={patient?.preferred_language}
        createdAt={patient?.created_at}
        activeTab="documents"
        documentCount={documents.length}
      />

      <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {uploadSuccess && (
          <div className="flex items-center gap-2 rounded-lg border border-success-border bg-success-soft px-4 py-3 text-xs font-medium text-success">
            <Icon name="check-circle" className="w-4 h-4" />
            {uploadSuccess}
          </div>
        )}
        {err && <ErrorBanner message={err} />}

        {/* Upload */}
        <Card>
          <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Upload clinical document</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Images or PDFs are OCR-processed locally on this machine.
              </p>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-ink-muted" htmlFor="doc-lang">
                Language
              </label>
              <select
                id="doc-lang"
                value={docLang}
                onChange={(e) => setDocLang(e.target.value)}
                className="select h-8 py-1 text-xs w-36"
              >
                <option value="en">English</option>
                <option value="hi">हिन्दी (Hindi)</option>
              </select>
            </div>
          </div>
          <div className="p-5">
            <label className="flex cursor-pointer flex-col items-center justify-center rounded-lg border border-dashed border-line-strong bg-surface-muted/40 px-6 py-10 text-center transition-colors hover:border-accent hover:bg-accent-soft/40">
              <span className="mb-3 flex h-10 w-10 items-center justify-center rounded-lg bg-surface text-ink-muted border border-line">
                {uploading ? <LoadingState label="" /> : <Icon name="upload" className="w-5 h-5" />}
              </span>
              <span className="text-sm font-medium text-ink">
                {uploading ? "Extracting OCR text and normalizing..." : "Click to choose a file"}
              </span>
              <span className="mt-1 text-xs text-ink-subtle">
                PDF, JPG, PNG or WEBP · max 25 MB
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
        </Card>

        {/* Documents */}
        <div>
          <div className="mb-3 flex items-center justify-between">
            <h2 className="text-sm font-semibold text-ink">
              Documents <span className="text-ink-subtle num">({documents.length})</span>
            </h2>
            <span className="text-xs text-ink-muted">
              Open a document to inspect OCR regions
            </span>
          </div>

          {loading ? (
            <LoadingState label="Loading clinical documents..." />
          ) : documents.length === 0 ? (
            <EmptyState
              className="bg-surface"
              icon="folder"
              title="No documents uploaded yet"
              description="Use the upload area above to add prescriptions, lab reports or discharge summaries."
            />
          ) : (
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
              {documents.map((d) => {
                const confPercent = d.verified_confidence
                  ? Math.round(d.verified_confidence * 100)
                  : 85;
                return (
                  <Card key={d.id} className="flex flex-col justify-between p-4">
                    <div>
                      <div className="flex items-start justify-between gap-3">
                        <div className="flex min-w-0 items-start gap-3">
                          <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-accent">
                            <Icon name="file-text" className="w-4 h-4" />
                          </span>
                          <div className="min-w-0">
                            <h3 className="truncate text-[13px] font-semibold text-ink">
                              {d.filename}
                            </h3>
                            <p className="mt-0.5 text-[11px] text-ink-subtle">
                              {new Date(d.uploaded_at).toLocaleDateString()} ·{" "}
                              {(d.size_bytes / 1024).toFixed(1)} KB
                            </p>
                          </div>
                        </div>
                        {d.needs_review ? (
                          <Badge tone="warning">Needs review</Badge>
                        ) : (
                          <Badge tone="success">Verified</Badge>
                        )}
                      </div>

                      <div className="mt-4">
                        <div className="mb-1 flex items-center justify-between text-[11px]">
                          <span className="text-ink-muted">OCR confidence</span>
                          <span className="font-mono font-medium text-ink num">
                            {confPercent}%
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-full bg-surface-muted">
                          <div
                            className={
                              "h-full rounded-full " +
                              (confPercent >= 80
                                ? "bg-success"
                                : confPercent >= 60
                                ? "bg-warning"
                                : "bg-danger")
                            }
                            style={{ width: `${confPercent}%` }}
                          />
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-3 border-t border-line pt-3">
                      <Badge mono>{d.document_type || "prescription"}</Badge>
                      <Link
                        href={`/clinician/${patientId}/documents/${d.id}`}
                        className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                      >
                        Inspect OCR
                        <Icon name="chevron-right" className="w-3 h-3" />
                      </Link>
                    </div>
                  </Card>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </ClinicalShell>
  );
}
