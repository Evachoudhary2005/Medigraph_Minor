"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams, useRouter } from "next/navigation";
import BiomarkerTrendVisualizer, {
  BiomarkerCategory,
} from "@/components/BiomarkerTrendVisualizer";
import PrescriptionModal from "@/components/PrescriptionModal";
import ClinicianHeader from "@/components/ClinicianHeader";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
} from "@/components/ui";

type Patient = {
  id: string;
  synthetic_id: string;
  preferred_language: string;
  created_at: string;
};

type TimelineEvent = {
  id: string;
  event_date: string | null;
  kind: string;
  label: string;
  value: string;
  normalized: Record<string, any>;
  source: string;
  source_excerpt: string;
  confidence: number;
  needs_review: boolean;
  verification_status: string;
};

type Alert = {
  rule_id: string;
  name: string;
  severity: "urgent" | "caution" | "info";
  description: string;
  source_hint: string;
  evidence?: any[];
};

type SummarySection = {
  key: string;
  title: string;
  items: Array<{ event_id: string; text: string; confidence: number }>;
};

type SummaryData = {
  patient_id: string;
  draft: {
    generated_at: string;
    sections: SummarySection[];
  };
  alerts: Alert[];
  events_count: number;
};

type DocumentItem = {
  id: string;
  filename: string;
  document_type: string;
  language: string;
  size_bytes: number;
  uploaded_at: string;
  needs_review: boolean;
  verified_confidence?: number;
};

function formatClinicalSummaryItem(text: string): string | null {
  const t = (text || "").trim();
  if (!t || /^\d+$/.test(t)) return null;
  if (t.startsWith("{") && t.endsWith("}")) {
    try {
      const parsed = JSON.parse(t);
      if (parsed.value !== undefined && parsed.unit) return `${parsed.value} ${parsed.unit}`;
      if (parsed.value !== undefined) return `Value: ${parsed.value}`;
    } catch {
      return null;
    }
  }
  if (t.startsWith("[") && t.endsWith("]")) {
    try {
      const parsed = JSON.parse(t);
      if (Array.isArray(parsed)) return parsed.join(", ");
    } catch {
      return null;
    }
  }
  return t;
}

function formatEventLabel(label: string): string {
  const l = (label || "").trim();
  const map: Record<string, string> = {
    q_cc_main: "Chief Complaint",
    q_cc_duration: "Symptom Duration",
    q_cc_severity: "Pain Severity",
    q_hpi_onset: "Symptom Onset",
    q_hpi_associated: "Associated Symptoms",
    q_med_current: "Current Medications",
    q_allergy_history: "Allergy History",
  };
  return map[l] || l.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
}

function formatEventValue(value: string): string {
  const v = (value || "").trim();
  if (v.startsWith("{") && v.endsWith("}")) {
    try {
      const p = JSON.parse(v);
      if (p.value !== undefined && p.unit) return `${p.value} ${p.unit}`;
    } catch {}
  }
  if (v.startsWith("[") && v.endsWith("]")) {
    try {
      const p = JSON.parse(v);
      if (Array.isArray(p)) return p.join(", ");
    } catch {}
  }
  return v;
}

function eventTone(kind: string) {
  switch (kind) {
    case "medication":
      return "accent";
    case "lab_value":
    case "vital":
    case "observation":
      return "purple";
    case "demographic":
    case "date":
      return "neutral";
    default:
      return "warning";
  }
}

export default function ClinicianPatient360Page() {
  const router = useRouter();
  const routeParams = useParams();
  const initialPatientId = ((routeParams?.patientId as string) || "SYN-0001").trim();
  const [activePatientId, setActivePatientId] = useState(initialPatientId);
  const [patient, setPatient] = useState<Patient | null>(null);
  const [timeline, setTimeline] = useState<TimelineEvent[]>([]);
  const [summary, setSummary] = useState<SummaryData | null>(null);
  const [documents, setDocuments] = useState<DocumentItem[]>([]);
  const [biomarkers, setBiomarkers] = useState<BiomarkerCategory[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [aiErr, setAiErr] = useState<string | null>(null);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [showPrescriptionModal, setShowPrescriptionModal] = useState(false);

  useEffect(() => {
    setActivePatientId(initialPatientId);
  }, [initialPatientId]);

  useEffect(() => {
    if (!activePatientId) return;
    let mounted = true;
    (async () => {
      setLoading(true);
      setErr(null);
      try {
        const [pRes, tRes, sRes, dRes, bRes] = await Promise.all([
          fetch(`/api/v1/patients/${encodeURIComponent(activePatientId)}`),
          fetch(`/api/v1/timeline?patient_id=${encodeURIComponent(activePatientId)}`),
          fetch(`/api/v1/summary/${encodeURIComponent(activePatientId)}`),
          fetch(`/api/v1/documents?patient_id=${encodeURIComponent(activePatientId)}`),
          fetch(`/api/v1/patients/${encodeURIComponent(activePatientId)}/biomarkers`),
        ]);
        if (!pRes.ok) {
          if (pRes.status === 404) {
            throw new Error(`Patient "${activePatientId}" was not found.`);
          }
          throw new Error(`Failed to load patient (HTTP ${pRes.status}).`);
        }
        const pData = await pRes.json();
        if (!mounted) return;
        setPatient(pData);
        if (tRes.ok) setTimeline(await tRes.json());
        if (sRes.ok) setSummary(await sRes.json());
        if (dRes.ok) setDocuments(await dRes.json());
        if (bRes.ok) {
          const bData = await bRes.json();
          setBiomarkers(bData.categories || []);
        }
      } catch (e: any) {
        if (!mounted) return;
        const msg = e?.message || String(e);
        setErr(
          msg.includes("Failed to fetch")
            ? "Local API server is unreachable. Make sure the backend is running."
            : msg
        );
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [activePatientId]);

  const demographics = useMemo(() => {
    const demoEvents = timeline.filter((e) => e.kind === "demographic" || e.kind === "date");
    let gender = "Unspecified";
    let dob = "";
    for (const d of demoEvents) {
      if (d.label.toLowerCase().includes("gender")) gender = d.value;
      if (d.label.toLowerCase().includes("birth") || d.label.toLowerCase().includes("dob")) {
        dob = d.value;
      }
    }
    return { gender, dob };
  }, [timeline]);

  const medications = useMemo(() => {
    const medEvents = timeline.filter((e) => e.kind === "medication");
    const seen = new Set<string>();
    const list: Array<{
      id: string;
      brand: string;
      generic: string;
      dose: string;
      frequency: string;
      drugClass: string;
      confidence: number;
      suspicious: boolean;
      suspiciousReason?: string;
    }> = [];
    for (const m of medEvents) {
      const norm = m.normalized || {};
      const key = (norm.generic || m.label || "").toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.add(key);
      list.push({
        id: m.id,
        brand: norm.brand || m.label,
        generic: norm.generic || m.label,
        dose: norm.dose_value ? `${norm.dose_value}${norm.dose_unit || "mg"}` : m.value,
        frequency: norm.frequency || "OD",
        drugClass: norm.drug_class || "General",
        confidence: m.confidence || 0.9,
        suspicious: !!norm.suspicious_dose,
        suspiciousReason: norm.suspicious_reason,
      });
    }
    return list;
  }, [timeline]);

  const labAndVitals = useMemo(() => {
    return timeline
      .filter((e) => e.kind === "lab_value" || e.kind === "vital" || e.kind === "observation")
      .map((e) => {
        let flag: "normal" | "abnormal" = "normal";
        const valNum = parseFloat(e.value.replace(/[^0-9.]/g, ""));
        const lbl = e.label.toLowerCase();
        if (!isNaN(valNum)) {
          if (lbl.includes("glucose") && valNum > 140) flag = "abnormal";
          if (lbl.includes("creatinine") && valNum > 1.3) flag = "abnormal";
          if (lbl.includes("bp") && valNum > 130) flag = "abnormal";
        }
        return {
          id: e.id,
          label: e.label,
          value: e.value,
          date: e.event_date ? new Date(e.event_date).toLocaleDateString() : "Recent",
          flag,
          confidence: e.confidence,
        };
      });
  }, [timeline]);

  const uniqueDocuments = useMemo(() => {
    const map = new Map<string, { doc: DocumentItem; count: number }>();
    for (const d of documents) {
      const existing = map.get(d.filename);
      if (existing) existing.count += 1;
      else map.set(d.filename, { doc: d, count: 1 });
    }
    return Array.from(map.values());
  }, [documents]);

  async function handleGenerateAi() {
    if (!patient) return;
    setGeneratingAi(true);
    setAiErr(null);
    try {
      const res = await fetch(`/api/v1/summary/${patient.id}/generate?actor=clinician`, {
        method: "POST",
      });
      if (!res.ok) throw new Error("AI generation failed");
      router.push(`/clinician/${patient.id}/summary`);
    } catch (e: any) {
      setAiErr(`Error generating AI draft: ${e?.message}`);
    } finally {
      setGeneratingAi(false);
    }
  }

  if (loading) {
    return (
      <ClinicalShell active="patients">
        <LoadingState label="Loading patient overview..." />
      </ClinicalShell>
    );
  }

  if (err || !patient) {
    return (
      <ClinicalShell active="patients">
        <div className="mx-auto max-w-lg px-4 py-20">
          <Card className="p-8 text-center">
            <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-lg bg-warning-soft text-warning">
              <Icon name="alert-triangle" className="w-5 h-5" />
            </div>
            <h2 className="text-base font-semibold text-ink">Unable to load patient</h2>
            <p className="mt-2 rounded-lg border border-line bg-surface-muted px-3 py-2 font-mono text-xs text-ink-muted">
              {err}
            </p>
            <div className="mt-5 flex justify-center gap-2">
              <Button onClick={() => window.location.reload()} icon="refresh">
                Retry
              </Button>
              <ButtonLink href="/clinician" variant="primary">
                Back to patients
              </ButtonLink>
            </div>
          </Card>
        </div>
      </ClinicalShell>
    );
  }

  const urgentAlerts = summary?.alerts?.filter((a) => a.severity === "urgent") || [];
  const otherAlerts = summary?.alerts?.filter((a) => a.severity !== "urgent") || [];

  return (
    <ClinicalShell active="patients">
      <ClinicianHeader
        patientId={patient.id}
        syntheticId={patient.synthetic_id}
        preferredLanguage={patient.preferred_language}
        createdAt={patient.created_at}
        gender={demographics.gender}
        activeTab="overview"
        documentCount={documents.length}
        onOpenRxModal={() => setShowPrescriptionModal(true)}
        onGenerateAi={handleGenerateAi}
        generatingAi={generatingAi}
        onSwitchPatient={(targetId) => setActivePatientId(targetId)}
      />

      <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        {aiErr && <ErrorBanner message={aiErr} />}

        {/* Alerts */}
        {urgentAlerts.length > 0 && (
          <Card className="border-danger-border bg-danger-soft/60">
            <div className="flex items-start gap-3 px-5 py-4">
              <Icon name="alert-triangle" className="mt-0.5 w-4 h-4 shrink-0 text-danger" />
              <div className="min-w-0 flex-1">
                <h2 className="text-sm font-semibold text-danger">
                  Critical alerts ({urgentAlerts.length})
                </h2>
                <div className="mt-2 grid gap-2 md:grid-cols-2">
                  {urgentAlerts.map((a) => (
                    <div
                      key={a.rule_id}
                      className="rounded-lg border border-danger-border bg-surface px-3 py-2.5"
                    >
                      <div className="text-xs font-semibold text-ink">{a.name}</div>
                      <p className="mt-0.5 text-xs text-ink-muted">{a.description}</p>
                      <p className="mt-1 font-mono text-[11px] text-danger">
                        {a.source_hint}
                      </p>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </Card>
        )}

        {otherAlerts.length > 0 && (
          <Card className="border-warning-border bg-warning-soft/50">
            <div className="flex items-start gap-3 px-5 py-3.5">
              <Icon name="info" className="mt-0.5 w-4 h-4 shrink-0 text-warning" />
              <div className="flex flex-wrap gap-2">
                {otherAlerts.map((a) => (
                  <Badge key={a.rule_id} tone="warning">
                    {a.name}
                  </Badge>
                ))}
              </div>
            </div>
          </Card>
        )}

        {biomarkers.length > 0 && (
          <BiomarkerTrendVisualizer
            categories={biomarkers}
            lang={patient.preferred_language === "hi" ? "hi" : "en"}
            patientId={patient.id}
          />
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_320px]">
          <div className="space-y-6">
            {/* Clinical impression */}
            <Card>
              <CardHeader
                title="Clinical impression & care plan"
                description="Deterministic synthesis from complaints, timeline events and documents."
                icon="file-text"
                action={
                  <Link
                    href={`/clinician/${patient.id}/summary`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Open summary
                  </Link>
                }
              />
              <div className="space-y-4 p-5">
                {summary?.draft?.sections && summary.draft.sections.length > 0 ? (
                  summary.draft.sections.map((sec) => {
                    const items: string[] = [];
                    const seen = new Set<string>();
                    for (const it of sec.items) {
                      const fmt = formatClinicalSummaryItem(it.text);
                      if (!fmt) continue;
                      const k = fmt.toLowerCase();
                      if (seen.has(k)) continue;
                      seen.add(k);
                      items.push(fmt);
                    }
                    if (items.length === 0) return null;
                    return (
                      <div key={sec.key}>
                        <div className="mb-1.5 flex items-center justify-between">
                          <h3 className="text-xs font-semibold uppercase tracking-wide text-ink-muted">
                            {sec.title}
                          </h3>
                          <span className="text-[11px] text-ink-subtle num">
                            {items.length} {items.length === 1 ? "entry" : "entries"}
                          </span>
                        </div>
                        <ul className="space-y-1 rounded-lg border border-line bg-surface-muted/40 px-3.5 py-2.5">
                          {items.map((text, i) => (
                            <li key={i} className="flex gap-2 text-[13px] leading-5 text-ink">
                              <span className="mt-2 h-1 w-1 shrink-0 rounded-full bg-accent" />
                              {text}
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })
                ) : (
                  <EmptyState
                    icon="file-text"
                    title="No summary draft yet"
                    description="Generate an AI clinical note to see the clinical impression here."
                    action={
                      <Button
                        variant="primary"
                        size="sm"
                        icon="sparkle"
                        loading={generatingAi}
                        onClick={handleGenerateAi}
                      >
                        Run AI Note
                      </Button>
                    }
                  />
                )}
              </div>
            </Card>

            {/* Active medications */}
            <Card className="overflow-hidden">
              <CardHeader
                title="Active medications"
                description="Deduplicated across timeline and prescriptions."
                icon="pill"
                action={<Badge mono>{medications.length}</Badge>}
              />
              {medications.length === 0 ? (
                <div className="p-5">
                  <EmptyState icon="pill" title="No medications recorded" />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="table-base min-w-[620px]">
                    <thead>
                      <tr>
                        <th>Medication</th>
                        <th>Dose</th>
                        <th>Frequency</th>
                        <th>Class</th>
                        <th>Safety</th>
                      </tr>
                    </thead>
                    <tbody>
                      {medications.map((m) => (
                        <tr key={m.id}>
                          <td>
                            <div className="text-[13px] font-semibold text-ink">{m.generic}</div>
                            {m.brand && m.brand !== m.generic && (
                              <div className="text-[11px] text-ink-subtle">{m.brand}</div>
                            )}
                          </td>
                          <td className="font-mono text-xs text-ink-muted">{m.dose}</td>
                          <td>
                            <Badge mono>{m.frequency}</Badge>
                          </td>
                          <td className="text-xs text-ink-muted capitalize">{m.drugClass}</td>
                          <td>
                            {m.suspicious ? (
                              <Badge tone="warning">Check dose</Badge>
                            ) : (
                              <Badge tone="success">OK</Badge>
                            )}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </Card>

            {/* Biomarkers & vitals list */}
            <Card>
              <CardHeader
                title="Biomarkers & vitals"
                icon="heart"
                action={
                  <span className="text-[11px] text-ink-subtle num">
                    {labAndVitals.length} measurements
                  </span>
                }
              />
              <div className="p-5">
                {labAndVitals.length === 0 ? (
                  <EmptyState icon="heart" title="No vital signs or lab facts recorded" />
                ) : (
                  <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
                    {labAndVitals.map((l) => (
                      <div
                        key={l.id}
                        className="rounded-lg border border-line bg-surface-muted/40 px-3.5 py-2.5"
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate text-xs text-ink-muted">{l.label}</span>
                          {l.flag === "abnormal" && <Badge tone="warning">Abnormal</Badge>}
                        </div>
                        <div className="mt-1 font-mono text-sm font-semibold text-ink">
                          {l.value}
                        </div>
                        <div className="mt-0.5 text-[11px] text-ink-subtle">{l.date}</div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            {/* Recent timeline */}
            <Card>
              <CardHeader
                title="Recent activity"
                icon="activity"
                action={
                  <Link
                    href={`/clinician/${patient.id}/timeline`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Full timeline
                  </Link>
                }
              />
              <div className="p-5">
                {timeline.length === 0 ? (
                  <EmptyState icon="activity" title="No timeline events yet" />
                ) : (
                  <div className="divide-y divide-line">
                    {timeline.slice(0, 6).map((e) => (
                      <div key={e.id} className="flex items-start gap-3 py-2.5 first:pt-0 last:pb-0">
                        <Badge tone={eventTone(e.kind) as any}>
                          {e.kind.replace(/_/g, " ")}
                        </Badge>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] text-ink">
                            <span className="font-medium">{formatEventLabel(e.label)}:</span>{" "}
                            <span className="text-ink-muted">
                              {formatEventValue(e.value)}
                            </span>
                          </div>
                        </div>
                        <span className="shrink-0 text-[11px] text-ink-subtle num">
                          {e.event_date ? new Date(e.event_date).toLocaleDateString() : "Recent"}
                        </span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>

          {/* Right rail */}
          <div className="space-y-6">
            <Card>
              <CardHeader title="Patient snapshot" icon="user" />
              <div className="space-y-3 p-5 text-xs">
                <div className="flex justify-between gap-3">
                  <span className="text-ink-muted">Synthetic ID</span>
                  <span className="font-mono font-medium text-ink">{patient.synthetic_id}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-muted">Language</span>
                  <Badge mono>{patient.preferred_language?.toUpperCase()}</Badge>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-muted">Gender</span>
                  <span className="font-medium capitalize text-ink">{demographics.gender}</span>
                </div>
                {demographics.dob && (
                  <div className="flex justify-between gap-3">
                    <span className="text-ink-muted">Date of birth</span>
                    <span className="font-medium text-ink">{demographics.dob}</span>
                  </div>
                )}
                <div className="flex justify-between gap-3">
                  <span className="text-ink-muted">Timeline events</span>
                  <span className="font-medium text-ink num">{timeline.length}</span>
                </div>
                <div className="flex justify-between gap-3">
                  <span className="text-ink-muted">Documents</span>
                  <span className="font-medium text-ink num">{documents.length}</span>
                </div>
              </div>
            </Card>

            <Card>
              <CardHeader
                title="Documents"
                icon="folder"
                action={
                  <Link
                    href={`/clinician/${patient.id}/documents`}
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    Manage
                  </Link>
                }
              />
              <div className="p-3">
                {uniqueDocuments.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-ink-muted">
                    No documents on file.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {uniqueDocuments.slice(0, 5).map(({ doc, count }) => (
                      <div
                        key={doc.id}
                        className="flex items-center gap-2.5 rounded-lg px-2 py-2 hover:bg-surface-muted"
                      >
                        <Icon name="file-text" className="w-3.5 h-3.5 shrink-0 text-ink-subtle" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-ink">
                            {doc.filename}
                          </div>
                          <div className="text-[11px] text-ink-subtle capitalize">
                            {doc.document_type?.replace(/_/g, " ")} · {doc.language}
                            {count > 1 ? ` · ${count} versions` : ""}
                          </div>
                        </div>
                        {doc.needs_review && <Badge tone="warning">Review</Badge>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <div className="space-y-2 p-4">
                <ButtonLink
                  href={`/clinician/${patient.id}/summary`}
                  variant="secondary"
                  className="w-full justify-start"
                  icon="file-text"
                >
                  Clinical Summary & CDS
                </ButtonLink>
                <ButtonLink
                  href={`/clinician/${patient.id}/timeline`}
                  variant="secondary"
                  className="w-full justify-start"
                  icon="activity"
                >
                  Patient Timeline
                </ButtonLink>
                <ButtonLink
                  href={`/clinician/${patient.id}/documents`}
                  variant="secondary"
                  className="w-full justify-start"
                  icon="folder"
                >
                  Document OCR Review
                </ButtonLink>
                <ButtonLink
                  href={`/clinician/${patient.id}/orchestrate`}
                  variant="secondary"
                  className="w-full justify-start"
                  icon="play"
                >
                  Pipeline Orchestrator
                </ButtonLink>
                <Button
                  variant="primary"
                  className="w-full justify-center"
                  icon="pill"
                  onClick={() => setShowPrescriptionModal(true)}
                >
                  Write Prescription
                </Button>
              </div>
            </Card>
          </div>
        </div>
      </div>

      <PrescriptionModal
        patientId={patient.id}
        isOpen={showPrescriptionModal}
        onClose={() => setShowPrescriptionModal(false)}
        onPrescriptionSaved={() => window.location.reload()}
      />
    </ClinicalShell>
  );
}
