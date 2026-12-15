"use client";
import React, { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import PrescriptionModal from "@/components/PrescriptionModal";
import { getUser } from "@/lib/auth";
import Icon from "@/components/ui/Icon";
import { Badge, Button, cx } from "@/components/ui";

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

const TABS: Array<{
  key: ClinicianTab;
  label: string;
  segment: string;
  icon: "user" | "file-text" | "activity" | "folder" | "play";
}> = [
  { key: "overview", label: "Overview", segment: "", icon: "user" },
  { key: "summary", label: "Clinical Summary", segment: "/summary", icon: "file-text" },
  { key: "timeline", label: "Timeline", segment: "/timeline", icon: "activity" },
  { key: "documents", label: "Documents", segment: "/documents", icon: "folder" },
  { key: "orchestrate", label: "Pipeline", segment: "/orchestrate", icon: "play" },
];

export default function ClinicianHeader({
  patientId,
  syntheticId,
  preferredLanguage,
  createdAt,
  gender,
  activeTab,
  documentCount,
  onOpenRxModal,
  onGenerateAi,
  generatingAi = false,
}: ClinicianHeaderProps) {
  const router = useRouter();
  const [internalPatient, setInternalPatient] = useState<{
    synthetic_id?: string;
    preferred_language?: string;
    created_at?: string;
    gender?: string;
  } | null>(null);
  const [localRxModalOpen, setLocalRxModalOpen] = useState(false);
  const [localGenerating, setLocalGenerating] = useState(false);
  const [localErr, setLocalErr] = useState<string | null>(null);
  const [localDocCount, setLocalDocCount] = useState<number | undefined>(documentCount);

  useEffect(() => {
    const user = getUser();
    if (!user) {
      router.replace("/login");
      return;
    }
    if (user.role === "patient") {
      router.replace(user.patient_id ? `/patient/${user.patient_id}` : "/patient");
    }
  }, [router]);

  useEffect(() => {
    setLocalDocCount(documentCount);
  }, [documentCount]);

  useEffect(() => {
    if (!patientId) return;
    let mounted = true;
    const needsInfo = !syntheticId || !preferredLanguage || !createdAt;
    if (needsInfo) {
      fetch(`/api/v1/patients/${encodeURIComponent(patientId)}`)
        .then((r) => (r.ok ? r.json() : null))
        .then((p) => {
          if (mounted && p) {
            setInternalPatient({
              synthetic_id: p.synthetic_id,
              preferred_language: p.preferred_language,
              created_at: p.created_at,
              gender: p.demographics?.gender,
            });
          }
        })
        .catch(() => {});
    }
    if (documentCount === undefined) {
      fetch(`/api/v1/documents?patient_id=${encodeURIComponent(patientId)}`)
        .then((r) => (r.ok ? r.json() : []))
        .then((docs) => {
          if (mounted && Array.isArray(docs)) setLocalDocCount(docs.length);
        })
        .catch(() => {});
    }
    return () => {
      mounted = false;
    };
  }, [patientId, syntheticId, preferredLanguage, createdAt, documentCount]);

  let rawSyn = syntheticId || internalPatient?.synthetic_id || "";
  if (!rawSyn && patientId) {
    rawSyn = patientId.startsWith("SYN-") ? patientId : `SYN-${patientId.slice(0, 4).toUpperCase()}`;
  }
  const synMatch = rawSyn.toUpperCase().trim().match(/^SYN-0*(\d+)$/);
  const displaySyntheticId = synMatch
    ? `SYN-${synMatch[1].padStart(3, "0")}`
    : rawSyn || "PATIENT";
  const displayLang = (preferredLanguage || internalPatient?.preferred_language || "en").toUpperCase();
  const displayCreatedAt = createdAt || internalPatient?.created_at || "";
  const displayGender = gender || internalPatient?.gender || "—";

  async function triggerAi() {
    if (onGenerateAi) {
      onGenerateAi();
      return;
    }
    setLocalGenerating(true);
    setLocalErr(null);
    try {
      const res = await fetch("/api/v1/ai/generate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ patient_id: patientId }),
      });
      if (!res.ok) throw new Error(await res.text());
      router.push(`/clinician/${encodeURIComponent(patientId)}/summary`);
    } catch (e: any) {
      setLocalErr(`AI generation failed: ${e?.message || String(e)}`);
    } finally {
      setLocalGenerating(false);
    }
  }

  const generating = generatingAi || localGenerating;
  const patientKey = encodeURIComponent(patientId);
  const initials = displaySyntheticId.replace(/^SYN-/, "").slice(-2).toUpperCase();

  return (
    <>
      <header className="sticky top-[53px] z-20 border-b border-line bg-surface/95 backdrop-blur lg:top-0 print:hidden">
        <div className="mx-auto max-w-[1400px] px-4 pt-3 sm:px-6 lg:px-8">
          {/* Identity row */}
          <div className="flex flex-wrap items-center justify-between gap-3 pb-3">
            <div className="flex min-w-0 items-center gap-3">
              <Link
                href="/clinician"
                className="flex h-7 w-7 shrink-0 items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                title="Back to patients"
                aria-label="Back to patients"
              >
                <Icon name="arrow-left" className="w-3.5 h-3.5" />
              </Link>
              <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-xs font-semibold text-accent">
                {initials}
              </span>
              <div className="min-w-0">
                <div className="flex flex-wrap items-center gap-2">
                  <h1 className="font-mono text-base font-semibold tracking-tight text-ink">
                    {displaySyntheticId}
                  </h1>
                  <Badge tone="success">Consent active</Badge>
                  <Badge mono>{displayLang}</Badge>
                </div>
                <div className="mt-0.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-ink-muted">
                  <span className="font-mono">ID {patientId.slice(0, 8)}</span>
                  {displayCreatedAt && (
                    <>
                      <span className="text-line-strong">·</span>
                      <span>
                        Registered {new Date(displayCreatedAt).toLocaleDateString()}
                      </span>
                    </>
                  )}
                  <span className="text-line-strong">·</span>
                  <span className="capitalize">{displayGender}</span>
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <a
                href={`/api/v1/summary/${patientKey}/pdf`}
                target="_blank"
                rel="noreferrer"
                className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
              >
                <Icon name="download" className="w-3.5 h-3.5" />
                PDF Note
              </a>
              <Button
                size="sm"
                variant="secondary"
                icon="pill"
                onClick={() => {
                  if (onOpenRxModal) onOpenRxModal();
                  else setLocalRxModalOpen(true);
                }}
              >
                Write Rx
              </Button>
              <Button
                size="sm"
                variant="primary"
                icon="sparkle"
                loading={generating}
                onClick={triggerAi}
              >
                {generating ? "Generating..." : "Run AI Note"}
              </Button>
            </div>
          </div>

          {localErr && (
            <div className="mb-2 flex items-center justify-between gap-3 rounded-lg border border-danger-border bg-danger-soft px-3 py-2 text-xs font-medium text-danger">
              <span className="flex items-center gap-2">
                <Icon name="alert-triangle" className="w-3.5 h-3.5 shrink-0" />
                {localErr}
              </span>
              <button
                type="button"
                onClick={() => setLocalErr(null)}
                className="rounded p-0.5 hover:bg-danger/10"
                aria-label="Dismiss"
              >
                <Icon name="x" className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {/* Tabs row */}
          <nav className="flex items-center gap-1 overflow-x-auto">
            {TABS.map((tab) => {
              const isActive = activeTab === tab.key;
              const href = `/clinician/${patientKey}${tab.segment}`;
              return (
                <Link
                  key={tab.key}
                  href={href}
                  className={cx(
                    "relative flex h-9 items-center gap-1.5 whitespace-nowrap rounded-t-md px-3 text-[13px] font-medium transition-colors",
                    isActive
                      ? "text-accent"
                      : "text-ink-muted hover:bg-surface-muted hover:text-ink"
                  )}
                >
                  <Icon name={tab.icon} className="w-3.5 h-3.5" />
                  {tab.label}
                  {tab.key === "documents" && localDocCount !== undefined && (
                    <span className="rounded bg-surface-muted px-1.5 py-0.5 text-[10px] font-semibold text-ink-muted num">
                      {localDocCount}
                    </span>
                  )}
                  {isActive && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
                  )}
                </Link>
              );
            })}
          </nav>
        </div>
      </header>

      <PrescriptionModal
        patientId={patientId}
        isOpen={localRxModalOpen}
        onClose={() => setLocalRxModalOpen(false)}
        onPrescriptionSaved={() => window.location.reload()}
      />
    </>
  );
}
