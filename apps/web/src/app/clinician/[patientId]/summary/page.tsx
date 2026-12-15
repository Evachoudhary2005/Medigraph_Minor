"use client";
import { useEffect, useMemo, useState } from "react";
import FhirPanel from "@/components/FhirPanel";
import ClinicianHeader from "@/components/ClinicianHeader";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Button,
  ButtonLink,
  Card,
  CardHeader,
  DataRow,
  Dialog,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  cx,
} from "@/components/ui";

type Item = {
  event_id: string;
  text: string;
  confidence: number;
  source: string;
  needs_review: boolean;
  verification_status: string;
  warnings: string[];
};

type Section = { key: string; title: string; items: Item[] };

type Draft = {
  patient_id: string;
  generated_at: string;
  sections: Section[];
  stats: { total_facts: number; low_confidence: number; pending_verification: number };
};

type Evidence = {
  event_id: string;
  label: string;
  value: string;
  source: string;
  confidence: number;
};

type Alert = {
  rule_id: string;
  name: string;
  severity: "urgent" | "caution" | "info";
  description: string;
  source_hint: string;
  evidence: Evidence[];
};

type SummaryResponse = {
  patient_id: string;
  draft: Draft;
  alerts: Alert[];
  events_count: number;
};

type Consent = {
  id: string;
  purpose: string;
  granted: boolean;
  granted_at: string;
  revoked_at: string | null;
};

type AuditEntry = {
  id: string;
  actor: string;
  action: string;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, any>;
  created_at: string;
};

type AiSummary = {
  patient_id: string;
  draft_id: string;
  narrative: string;
  status: string;
  version: number;
  model_note: string;
  created_at: string;
};

const QUESTION_LABELS: Record<string, string> = {
  q_cc_main: "Chief Complaint",
  q_cc_duration: "Duration of Symptoms",
  q_cc_severity: "Severity Assessment",
  q_hpi_onset: "Onset of Symptoms",
  q_hpi_associated: "Associated Symptoms",
  q_pmh_conditions: "Chronic Medical History",
  q_med_allergies: "Drug / Medical Allergies",
  q_med_allergies_detail: "Allergy Details",
  q_pers_smoking: "Smoking History",
  q_pers_alcohol: "Alcohol Consumption",
  gender: "Biological Gender",
  issue_date: "Encounter / Document Date",
  date_of_birth: "Date of Birth",
};

function formatValue(val: any): string {
  if (!val) return "None reported";

  let parsed = val;
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (
      (trimmed.startsWith("{") && trimmed.endsWith("}")) ||
      (trimmed.startsWith("[") && trimmed.endsWith("]"))
    ) {
      try {
        parsed = JSON.parse(trimmed);
      } catch {
        parsed = val;
      }
    }
  }

  if (parsed && typeof parsed === "object" && !Array.isArray(parsed) && parsed.value && parsed.unit) {
    return `${parsed.value} ${parsed.unit}`;
  }

  if (Array.isArray(parsed)) {
    if (parsed.length === 0) return "None reported";
    return parsed
      .map((item) => {
        const str = String(item).toLowerCase();
        if (str === "diabetes") return "Diabetes Mellitus";
        if (str === "hypertension") return "Hypertension";
        if (str === "heart") return "Heart Disease";
        if (str === "asthma") return "Asthma";
        if (str === "thyroid") return "Thyroid Disorder";
        if (str === "kidney") return "Kidney Disease";
        if (str === "fever") return "Fever";
        if (str === "nausea") return "Nausea";
        if (str === "vomiting") return "Vomiting";
        if (str === "headache") return "Headache";
        if (str === "dizziness") return "Dizziness";
        if (str === "cough") return "Cough";
        if (str === "breath") return "Breathing Difficulty";
        return str.charAt(0).toUpperCase() + str.slice(1);
      })
      .join(", ");
  }

  const str = String(parsed).trim();
  const lower = str.toLowerCase();

  if (lower === "1") return "Mild (Grade 1)";
  if (lower === "2") return "Moderate (Grade 2)";
  if (lower === "3") return "Severe (Grade 3)";
  if (lower === "4") return "Very Severe (Grade 4)";
  if (lower === "sudden") return "Sudden onset";
  if (lower === "gradual") return "Gradual onset";
  if (lower === "never") return "Never smoker";
  if (lower === "occasional") return "Occasional use";
  if (lower === "no") return "No known allergies (NKDA)";
  if (lower === "yes") return "Yes (Confirmed)";

  return str.charAt(0).toUpperCase() + str.slice(1);
}

function alertTone(severity: string): "danger" | "warning" | "accent" {
  if (severity === "urgent") return "danger";
  if (severity === "caution") return "warning";
  return "accent";
}

export default function SummaryDashboard({ params }: { params: { patientId: string } }) {
  const patientId = params.patientId;
  const [data, setData] = useState<SummaryResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Active view: "note" for Clinical Note narrative, "findings" for structured categories
  const [view, setView] = useState<"note" | "findings">("note");

  // Narrative clinical note state
  const [aiSummary, setAiSummary] = useState<AiSummary | null>(null);
  const [narrativeText, setNarrativeText] = useState("");
  const [isEditingNote, setIsEditingNote] = useState(false);
  const [generatingAi, setGeneratingAi] = useState(false);
  const [savingAction, setSavingAction] = useState<"save" | "approve" | null>(null);
  const [statusMsg, setStatusMsg] = useState<{ text: string; type: "ok" | "err" } | null>(null);

  // Drawers and panels
  const [showFhir, setShowFhir] = useState(false);
  const [showDrafts, setShowDrafts] = useState(false);
  const [draftsList, setDraftsList] = useState<any[]>([]);
  const [showAudit, setShowAudit] = useState(false);
  const [auditList, setAuditList] = useState<AuditEntry[]>([]);
  const [showConsents, setShowConsents] = useState(false);
  const [consentsList, setConsentsList] = useState<Consent[]>([]);

  async function loadData() {
    setErr(null);
    setLoading(true);
    try {
      const [sumRes, aiRes] = await Promise.all([
        fetch("/api/v1/summary/" + patientId),
        fetch("/api/v1/ai/patient/" + patientId + "/latest"),
      ]);

      if (!sumRes.ok) throw new Error(await sumRes.text());
      const sumJson: SummaryResponse = await sumRes.json();
      setData(sumJson);

      if (aiRes.ok) {
        const aiJson: AiSummary = await aiRes.json();
        setAiSummary(aiJson);
        setNarrativeText(aiJson.narrative || "");
      }
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    loadData();
    /* eslint-disable-next-line */
  }, [patientId]);

  // Generate new AI narrative
  async function generateNote() {
    setGeneratingAi(true);
    setStatusMsg(null);
    try {
      const r = await fetch("/api/v1/summary/" + patientId + "/generate?actor=clinician", {
        method: "POST",
      });
      if (!r.ok) throw new Error(await r.text());
      const result = await r.json();
      setNarrativeText(result.narrative);
      setAiSummary({
        patient_id: patientId,
        draft_id: result.draft_id,
        narrative: result.narrative,
        status: "ai_generated",
        version: result.version,
        model_note: result.model ? `via ${result.model}` : "",
        created_at: result.generated_at,
      });
      setStatusMsg({
        text: `AI clinical note generated (v${result.version}). Ready for review.`,
        type: "ok",
      });
      setIsEditingNote(true);
    } catch (e: any) {
      setStatusMsg({ text: "Generation failed: " + (e?.message ?? String(e)), type: "err" });
    } finally {
      setGeneratingAi(false);
    }
  }

  // Save or Approve the Clinical Note
  async function handleDecision(action: "approve" | "draft") {
    setSavingAction(action === "approve" ? "approve" : "save");
    setStatusMsg(null);
    try {
      if (aiSummary?.draft_id) {
        // If an AI draft exists, register the clinician decision
        const decRes = await fetch("/api/v1/ai/drafts/" + aiSummary.draft_id + "/decision", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            action: action === "approve" ? "approve" : "edit",
            edited_narrative: narrativeText,
            actor: "clinician",
          }),
        });
        if (!decRes.ok) throw new Error(await decRes.text());
      } else {
        // Otherwise save via summary endpoint
        const saveRes = await fetch("/api/v1/summary/" + patientId + "/save", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            sections: [
              {
                key: "narrative",
                title: "Clinical Note",
                items: [
                  {
                    event_id: "narrative",
                    text: narrativeText,
                    confidence: 1.0,
                    source: "clinician",
                  },
                ],
              },
            ],
            notes: action === "approve" ? "Approved by clinician" : "Working draft",
            actor: "clinician",
            status: action === "approve" ? "approved" : "draft",
          }),
        });
        if (!saveRes.ok) throw new Error(await saveRes.text());
      }

      setStatusMsg({
        text:
          action === "approve"
            ? "Clinical note verified and approved successfully."
            : "Working draft saved successfully.",
        type: "ok",
      });
      setIsEditingNote(false);
      await loadData();
    } catch (e: any) {
      setStatusMsg({ text: "Action failed: " + (e?.message ?? String(e)), type: "err" });
    } finally {
      setSavingAction(null);
    }
  }

  // Load versions
  async function loadVersions() {
    try {
      const r = await fetch("/api/v1/summary/" + patientId + "/drafts");
      if (!r.ok) throw new Error(await r.text());
      setDraftsList(await r.json());
      setShowDrafts(true);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  }

  async function loadSpecificDraft(draftId: string) {
    try {
      const r = await fetch("/api/v1/summary/drafts/" + draftId);
      if (!r.ok) throw new Error(await r.text());
      const j = await r.json();
      let narrative = "";
      for (const s of j.sections || []) {
        for (const it of s.items || []) {
          if (it.text) narrative = narrative ? narrative + "\n\n" + it.text : it.text;
        }
      }
      setNarrativeText(narrative);
      setAiSummary({
        patient_id: patientId,
        draft_id: j.id,
        narrative,
        status: j.status,
        version: j.version,
        model_note: j.notes || "",
        created_at: j.created_at,
      });
      setShowDrafts(false);
      setView("note");
      setStatusMsg({ text: `Loaded draft v${j.version} (${j.status}).`, type: "ok" });
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  }

  // Load Audit
  async function loadAudit() {
    try {
      const r = await fetch("/api/v1/consents/audit?patient_id=" + patientId);
      if (!r.ok) throw new Error(await r.text());
      setAuditList(await r.json());
      setShowAudit(true);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  }

  // Load Consent
  async function loadConsents() {
    try {
      const r = await fetch("/api/v1/consents/patient/" + patientId);
      if (!r.ok) throw new Error(await r.text());
      setConsentsList(await r.json());
      setShowConsents(true);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    }
  }

  const urgentAlerts = useMemo(
    () => (data?.alerts ?? []).filter((a) => a.severity === "urgent"),
    [data]
  );
  const otherAlerts = useMemo(
    () => (data?.alerts ?? []).filter((a) => a.severity !== "urgent"),
    [data]
  );

  const noteStatus = aiSummary?.status === "approved" ? "approved" : aiSummary ? "pending" : "none";

  return (
    <ClinicalShell active="patients">
      <ClinicianHeader
        patientId={patientId}
        activeTab="summary"
        onGenerateAi={generateNote}
        generatingAi={generatingAi}
      />

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 print:p-0">
        <PageHeader
          title="Clinical summary & CDS"
          description="Review structured findings, edit the clinical note, and sign off AI-generated drafts."
          actions={
            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <ButtonLink
                href={"/api/v1/summary/" + patientId + "/pdf"}
                target="_blank"
                rel="noreferrer"
                icon="download"
              >
                Download PDF
              </ButtonLink>
              <Button
                variant={showFhir ? "subtle" : "secondary"}
                icon="server"
                onClick={() => setShowFhir((prev) => !prev)}
              >
                FHIR panel
              </Button>
            </div>
          }
        />

        {/* Feedback messages */}
        {statusMsg && (
          <div
            className={cx(
              "flex items-center justify-between gap-3 rounded-lg border px-4 py-3 text-xs font-medium",
              statusMsg.type === "ok"
                ? "border-success-border bg-success-soft text-success"
                : "border-danger-border bg-danger-soft text-danger"
            )}
          >
            <span className="flex items-center gap-2">
              <Icon
                name={statusMsg.type === "ok" ? "check-circle" : "alert-triangle"}
                className="w-4 h-4 shrink-0"
              />
              {statusMsg.text}
            </span>
            <button
              type="button"
              onClick={() => setStatusMsg(null)}
              className="rounded p-0.5 opacity-70 hover:bg-black/5 hover:opacity-100"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {err && <ErrorBanner message={err} onRetry={loadData} />}

        {/* Clinical alerts */}
        {urgentAlerts.length > 0 && (
          <div className="space-y-3">
            {urgentAlerts.map((a) => (
              <div
                key={a.rule_id}
                className="rounded-card border border-danger-border bg-danger-soft/60 p-4"
              >
                <div className="flex items-start gap-3">
                  <Icon name="alert-triangle" className="mt-0.5 w-4 h-4 shrink-0 text-danger" />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <Badge tone="danger">Urgent clinical alert</Badge>
                      <span className="text-sm font-semibold text-ink">{a.name}</span>
                    </div>
                    <p className="mt-1.5 text-xs leading-5 text-ink-muted">{a.description}</p>
                    {a.evidence && a.evidence.length > 0 && (
                      <div className="mt-2 flex flex-wrap gap-1.5">
                        {a.evidence.map((ev) => (
                          <span
                            key={ev.event_id}
                            className="rounded-md border border-danger-border bg-surface px-2 py-0.5 text-[11px] text-ink-muted"
                          >
                            {ev.label}: <span className="font-medium text-ink">{String(ev.value)}</span>
                          </span>
                        ))}
                      </div>
                    )}
                    {a.source_hint && (
                      <p className="mt-1.5 font-mono text-[11px] text-danger">{a.source_hint}</p>
                    )}
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}

        {otherAlerts.length > 0 && (
          <div className="space-y-2">
            {otherAlerts.map((a) => {
              const tone = alertTone(a.severity);
              return (
                <div
                  key={a.rule_id}
                  className={cx(
                    "rounded-lg border px-4 py-3 text-xs",
                    tone === "warning" && "border-warning-border bg-warning-soft/60",
                    tone === "accent" && "border-accent-border bg-accent-soft/60",
                    tone === "danger" && "border-danger-border bg-danger-soft/60"
                  )}
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <Badge tone={tone}>{a.severity}</Badge>
                    <span className="font-semibold text-ink">{a.name}</span>
                    <span className="text-ink-muted">{a.description}</span>
                  </div>
                </div>
              );
            })}
          </div>
        )}

        {/* FHIR Panel */}
        {showFhir && (
          <Card className="overflow-hidden">
            <CardHeader
              icon="server"
              title="FHIR resource generation"
              description="Export an R4 bundle for this patient and validate against HAPI (local)."
              action={
                <Button size="sm" variant="ghost" icon="x" onClick={() => setShowFhir(false)}>
                  Close
                </Button>
              }
            />
            <div className="p-5">
              <FhirPanel patientId={patientId} />
            </div>
          </Card>
        )}

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_300px]">
          <div className="min-w-0 space-y-4">
            {/* View tabs */}
            <div className="flex items-center justify-between gap-3 border-b border-line">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setView("note")}
                  className={cx(
                    "relative flex items-center gap-2 px-3 py-2.5 text-[13px] font-medium transition-colors",
                    view === "note"
                      ? "text-accent"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Icon name="file-text" className="w-3.5 h-3.5" />
                  Clinical note
                  {noteStatus === "approved" && (
                    <span className="h-1.5 w-1.5 rounded-full bg-success" title="Approved" />
                  )}
                  {view === "note" && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
                  )}
                </button>
                <button
                  type="button"
                  onClick={() => setView("findings")}
                  className={cx(
                    "relative flex items-center gap-2 px-3 py-2.5 text-[13px] font-medium transition-colors",
                    view === "findings"
                      ? "text-accent"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  <Icon name="list" className="w-3.5 h-3.5" />
                  Structured findings
                  <Badge mono>{data?.events_count ?? 0}</Badge>
                  {view === "findings" && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
                  )}
                </button>
              </div>

              {view === "note" && (
                <div className="flex items-center gap-2 pb-1.5 print:hidden">
                  {!isEditingNote && narrativeText && (
                    <Button
                      size="sm"
                      icon="edit"
                      onClick={() => setIsEditingNote(true)}
                    >
                      Edit note
                    </Button>
                  )}
                  <Button
                    size="sm"
                    variant="primary"
                    icon="sparkle"
                    loading={generatingAi}
                    disabled={generatingAi}
                    onClick={generateNote}
                  >
                    {generatingAi ? "Synthesizing..." : "Regenerate with AI"}
                  </Button>
                </div>
              )}
            </div>

            {/* Clinical note */}
            {view === "note" && (
              <Card className="overflow-hidden">
                <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/40 px-5 py-4">
                  <div className="flex min-w-0 items-center gap-3">
                    <span
                      className={cx(
                        "flex h-9 w-9 shrink-0 items-center justify-center rounded-lg border",
                        noteStatus === "approved"
                          ? "border-success-border bg-success-soft text-success"
                          : "border-accent-border bg-accent-soft text-accent"
                      )}
                    >
                      <Icon
                        name={noteStatus === "approved" ? "check" : "file-text"}
                        className="w-4 h-4"
                      />
                    </span>
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-ink">Clinical note</span>
                        {noteStatus === "approved" ? (
                          <Badge tone="success">
                            Clinician approved · v{aiSummary?.version}
                          </Badge>
                        ) : noteStatus === "pending" ? (
                          <Badge tone="accent">
                            Pending approval · v{aiSummary?.version}
                          </Badge>
                        ) : (
                          <Badge>Not generated</Badge>
                        )}
                      </div>
                      {aiSummary && (
                        <p className="mt-0.5 text-[11px] text-ink-subtle">
                          Last modified{" "}
                          {new Date(aiSummary.created_at).toLocaleDateString()}
                          {aiSummary.model_note ? ` · ${aiSummary.model_note}` : ""}
                        </p>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center gap-2 print:hidden">
                    {isEditingNote && (
                      <Button
                        size="sm"
                        variant="secondary"
                        loading={savingAction === "save"}
                        disabled={savingAction !== null}
                        onClick={() => handleDecision("draft")}
                      >
                        {savingAction === "save" ? "Saving..." : "Save draft"}
                      </Button>
                    )}
                    <Button
                      size="sm"
                      variant="primary"
                      icon="check"
                      loading={savingAction === "approve"}
                      disabled={savingAction !== null || !narrativeText.trim()}
                      onClick={() => handleDecision("approve")}
                      className="!border-success !bg-success hover:!bg-[#0B6550]"
                    >
                      {savingAction === "approve" ? "Signing..." : "Approve & sign"}
                    </Button>
                  </div>
                </div>

                <div className="p-5">
                  {loading ? (
                    <LoadingState label="Loading clinical note..." />
                  ) : isEditingNote ? (
                    <div>
                      <label
                        className="label"
                        htmlFor="clinical-note-editor"
                      >
                        Clinical narrative (text / markdown)
                      </label>
                      <textarea
                        id="clinical-note-editor"
                        value={narrativeText}
                        onChange={(e) => setNarrativeText(e.target.value)}
                        rows={16}
                        className="input resize-y font-mono text-xs leading-6"
                        placeholder="Enter or edit clinical narrative..."
                      />
                      <div className="mt-2 flex items-center justify-between gap-3 text-[11px] text-ink-subtle">
                        <span>You can edit directly before signing. All changes are versioned.</span>
                        <button
                          type="button"
                          onClick={() => setIsEditingNote(false)}
                          className="font-medium text-accent hover:underline"
                        >
                          Exit edit mode
                        </button>
                      </div>
                    </div>
                  ) : narrativeText ? (
                    <div className="whitespace-pre-line rounded-lg border border-line bg-surface-muted/30 p-5 text-[13px] leading-6 text-ink">
                      {narrativeText}
                    </div>
                  ) : (
                    <EmptyState
                      icon="sparkle"
                      title="No clinical note generated yet"
                      description="Generate a clinical note to synthesize intake answers and uploaded documents into a structured narrative."
                      action={
                        <Button
                          variant="primary"
                          size="sm"
                          icon="sparkle"
                          loading={generatingAi}
                          onClick={generateNote}
                        >
                          Generate clinical note
                        </Button>
                      }
                    />
                  )}
                </div>
              </Card>
            )}

            {/* Structured findings */}
            {view === "findings" && (
              <div className="space-y-4">
                {loading ? (
                  <Card>
                    <LoadingState label="Loading structured findings..." />
                  </Card>
                ) : data?.draft?.sections && data.draft.sections.length > 0 ? (
                  data.draft.sections.map((sec) => (
                    <Card key={sec.key} className="overflow-hidden">
                      <CardHeader
                        title={sec.title}
                        action={
                          <span className="text-[11px] text-ink-subtle num">
                            {sec.items.length} recorded item{sec.items.length === 1 ? "" : "s"}
                          </span>
                        }
                      />
                      <div className="grid gap-2.5 p-5 sm:grid-cols-2">
                        {sec.items.map((it) => (
                          <div
                            key={it.event_id}
                            className="rounded-lg border border-line bg-surface-muted/30 p-3.5"
                          >
                            <div className="text-[13px] font-medium leading-snug text-ink">
                              {formatValue(it.text)}
                            </div>
                            <div className="mt-2 flex flex-wrap items-center gap-2">
                              <Badge mono>{it.source}</Badge>
                              {it.verification_status === "verified" && (
                                <Badge tone="success">
                                  <Icon name="check" className="w-3 h-3" />
                                  Verified
                                </Badge>
                              )}
                              {it.needs_review && <Badge tone="warning">Needs review</Badge>}
                              {typeof it.confidence === "number" && it.confidence > 0 && (
                                <span className="text-[10px] text-ink-subtle num">
                                  {Math.round(it.confidence * 100)}% conf.
                                </span>
                              )}
                            </div>
                          </div>
                        ))}
                      </div>
                    </Card>
                  ))
                ) : (
                  <EmptyState
                    className="bg-surface"
                    icon="list"
                    title="No structured findings documented"
                    description="Structured facts will appear here once intake answers or documents are processed."
                  />
                )}
              </div>
            )}
          </div>

          {/* Right rail */}
          <aside className="space-y-4">
            <Card>
              <CardHeader title="Summary metadata" icon="info" />
              <div className="space-y-2.5 p-4">
                <DataRow label="Patient ID">
                  <span className="font-mono text-[11px]">{patientId}</span>
                </DataRow>
                <DataRow label="Draft status">
                  {noteStatus === "approved" ? (
                    <Badge tone="success">Approved</Badge>
                  ) : noteStatus === "pending" ? (
                    <Badge tone="accent">Pending review</Badge>
                  ) : (
                    <Badge>Not generated</Badge>
                  )}
                </DataRow>
                {aiSummary && (
                  <>
                    <DataRow label="Version">v{aiSummary.version}</DataRow>
                    <DataRow label="Generated">
                      {new Date(aiSummary.created_at).toLocaleDateString()}
                    </DataRow>
                  </>
                )}
                <DataRow label="Structured facts">
                  <span className="num">{data?.events_count ?? 0}</span>
                </DataRow>
                {data?.draft?.generated_at && (
                  <DataRow label="Facts updated">
                    {new Date(data.draft.generated_at).toLocaleDateString()}
                  </DataRow>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader title="Records & tools" icon="folder" />
              <div className="space-y-1.5 p-3">
                <button
                  type="button"
                  onClick={loadVersions}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <Icon name="history" className="w-4 h-4" />
                  Version history
                </button>
                <button
                  type="button"
                  onClick={loadAudit}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <Icon name="shield" className="w-4 h-4" />
                  Audit trail
                </button>
                <button
                  type="button"
                  onClick={loadConsents}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <Icon name="lock" className="w-4 h-4" />
                  Consent records
                </button>
                <button
                  type="button"
                  onClick={() => setShowFhir((prev) => !prev)}
                  className="flex w-full items-center gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] font-medium text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                >
                  <Icon name="server" className="w-4 h-4" />
                  FHIR export
                </button>
              </div>
            </Card>

            {data?.draft?.stats && (
              <Card>
                <CardHeader title="Fact quality" icon="activity" />
                <div className="space-y-2.5 p-4">
                  <DataRow label="Total facts">{data.draft.stats.total_facts}</DataRow>
                  <DataRow label="Low confidence">
                    <span
                      className={
                        data.draft.stats.low_confidence > 0 ? "text-warning" : undefined
                      }
                    >
                      {data.draft.stats.low_confidence}
                    </span>
                  </DataRow>
                  <DataRow label="Pending verification">
                    <span
                      className={
                        data.draft.stats.pending_verification > 0 ? "text-warning" : undefined
                      }
                    >
                      {data.draft.stats.pending_verification}
                    </span>
                  </DataRow>
                </div>
              </Card>
            )}
          </aside>
        </div>

        {/* Version history dialog */}
        <Dialog
          open={showDrafts}
          onClose={() => setShowDrafts(false)}
          title="Summary version history"
          description="Load a previous draft into the note editor."
          size="lg"
        >
          {draftsList.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">No past drafts recorded.</p>
          ) : (
            <div className="space-y-2">
              {draftsList.map((d) => (
                <div
                  key={d.id}
                  className="flex items-center justify-between gap-3 rounded-lg border border-line p-3.5 text-xs"
                >
                  <div className="min-w-0">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-ink">Version {d.version}</span>
                      <Badge tone={d.status === "approved" ? "success" : "neutral"}>
                        {d.status}
                      </Badge>
                    </div>
                    <div className="mt-1 text-[11px] text-ink-subtle">
                      {new Date(d.created_at).toLocaleString()} by {d.actor}
                    </div>
                    {d.notes && (
                      <div className="mt-0.5 text-[11px] italic text-ink-subtle">{d.notes}</div>
                    )}
                  </div>
                  <Button size="sm" onClick={() => loadSpecificDraft(d.id)}>
                    Load
                  </Button>
                </div>
              ))}
            </div>
          )}
        </Dialog>

        {/* Audit log dialog */}
        <Dialog
          open={showAudit}
          onClose={() => setShowAudit(false)}
          title="Audit trail"
          description={`Activity recorded for ${patientId}`}
          size="lg"
        >
          {auditList.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">No audit entries recorded.</p>
          ) : (
            <div className="divide-y divide-line">
              {auditList.map((a) => (
                <div key={a.id} className="py-2.5 first:pt-0 last:pb-0">
                  <div className="flex items-center justify-between gap-3">
                    <span className="font-mono text-xs font-medium text-ink">{a.action}</span>
                    <span className="text-[10px] text-ink-subtle">
                      {new Date(a.created_at).toLocaleString()}
                    </span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-ink-muted">
                    Actor: {a.actor}
                    {a.resource_type ? ` · ${a.resource_type}` : ""}
                  </div>
                </div>
              ))}
            </div>
          )}
        </Dialog>

        {/* Consent dialog */}
        <Dialog
          open={showConsents}
          onClose={() => setShowConsents(false)}
          title="Consent records"
          description={`Patient consents on file for ${patientId}`}
          size="lg"
        >
          {consentsList.length === 0 ? (
            <p className="py-8 text-center text-xs text-ink-muted">No consents recorded.</p>
          ) : (
            <div className="space-y-2">
              {consentsList.map((c) => (
                <div
                  key={c.id}
                  className="flex items-start justify-between gap-3 rounded-lg border border-line p-3.5 text-xs"
                >
                  <div>
                    <div className="font-semibold text-ink">{c.purpose}</div>
                    <div className="mt-1 text-[11px] text-ink-muted">
                      Granted {new Date(c.granted_at).toLocaleString()}
                      {c.revoked_at
                        ? ` · Revoked ${new Date(c.revoked_at).toLocaleString()}`
                        : ""}
                    </div>
                  </div>
                  <Badge tone={c.granted && !c.revoked_at ? "success" : "neutral"}>
                    {c.granted && !c.revoked_at ? "Active" : "Inactive"}
                  </Badge>
                </div>
              ))}
            </div>
          )}
        </Dialog>
      </main>
    </ClinicalShell>
  );
}
