"use client";
import { useEffect, useState, useRef } from "react";
import Link from "next/link";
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
  ErrorBanner,
  PageHeader,
  cx,
} from "@/components/ui";

type OrchestrateResult = {
  patient_id: string;
  stage: string;
  log: string[];
  confidence: number | null;
  needs_review: boolean | null;
  timeline_count: number | null;
  narrative?: string | null;
  draft_id?: string | null;
  draft_version?: number | null;
  alerts: { rule_id: string; name: string; severity: string }[];
  summary_sections: { key: string; title: string; item_count: number }[];
  fhir: {
    resource_types: string[];
    validation: { valid: boolean; issues: string[]; entries: number } | null;
  };
  errors: string[];
};

type Doc = { id: string; filename: string; document_type: string; page_count?: number };

const PIPELINE_STAGES = [
  { id: "extract", name: "Ingestion & extraction", desc: "OCR parsing & clinical entity recognition" },
  { id: "validate", name: "Validation guard", desc: "Confidence scoring & clinical integrity check" },
  { id: "timeline", name: "Timeline synthesis", desc: "Temporal sequencing of clinical events" },
  { id: "summarize", name: "AI clinical summary", desc: "Local LLM clinical narrative draft" },
  { id: "alerts", name: "Safety & alert scan", desc: "Contraindications & clinical drug checks" },
  { id: "fhir", name: "FHIR R4 standardization", desc: "HL7 FHIR bundle synthesis & schema validation" },
  { id: "finalize", name: "Finalization", desc: "Draft staging & tamper-evident audit logging" },
];

export default function OrchestratePage({ params }: { params: { patientId: string } }) {
  const patientId = params.patientId;
  const [docs, setDocs] = useState<Doc[]>([]);
  const [selectedDoc, setSelectedDoc] = useState<string>("");
  const [running, setRunning] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const [activeStageIndex, setActiveStageIndex] = useState<number>(-1);
  const [result, setResult] = useState<OrchestrateResult | null>(null);
  const [err, setErr] = useState<string | null>(null);

  const timerRef = useRef<NodeJS.Timeout | null>(null);
  const stageTimerRef = useRef<NodeJS.Timeout | null>(null);

  async function loadDocs() {
    try {
      const r = await fetch("/api/v1/documents?patient_id=" + patientId);
      if (!r.ok) throw new Error(await r.text());
      const data: Doc[] = await r.json();
      setDocs(data);
      if (data.length > 0 && !selectedDoc) {
        setSelectedDoc(data[0].id);
      }
    } catch (e: any) {
      console.warn("Could not load documents:", e?.message ?? e);
    }
  }

  useEffect(() => {
    loadDocs();
  }, [patientId]);

  // Clean up timers on unmount
  useEffect(() => {
    return () => {
      if (timerRef.current) clearInterval(timerRef.current);
      if (stageTimerRef.current) clearInterval(stageTimerRef.current);
    };
  }, []);

  async function run() {
    setRunning(true);
    setErr(null);
    setResult(null);
    setElapsed(0);
    setActiveStageIndex(0);

    // Elapsed timer
    const startTime = Date.now();
    timerRef.current = setInterval(() => {
      setElapsed(Math.floor((Date.now() - startTime) / 1000));
    }, 500);

    // Simulate progressive stage activation while waiting for response
    let currentStage = 0;
    stageTimerRef.current = setInterval(() => {
      currentStage = Math.min(currentStage + 1, PIPELINE_STAGES.length - 2);
      setActiveStageIndex(currentStage);
    }, 3500);

    try {
      const r = await fetch("/api/v1/orchestrate/" + patientId, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          document_id: selectedDoc || null,
          actor: "clinician",
        }),
      });

      if (!r.ok) {
        const text = await r.text();
        throw new Error(text || "HTTP " + r.status);
      }

      const j: OrchestrateResult = await r.json();
      setResult(j);
      setActiveStageIndex(PIPELINE_STAGES.length - 1);
    } catch (e: any) {
      setErr("Orchestration encountered an issue: " + (e?.message ?? String(e)));
    } finally {
      if (timerRef.current) clearInterval(timerRef.current);
      if (stageTimerRef.current) clearInterval(stageTimerRef.current);
      setRunning(false);
    }
  }

  return (
    <ClinicalShell active="patients">
      <ClinicianHeader patientId={patientId} activeTab="orchestrate" />

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          title="Clinical pipeline"
          description="Run the multi-stage pipeline: ingest records, extract and validate facts, build timeline events, draft a clinical note, scan for alerts and compile FHIR R4 bundles."
        />

        {/* Controls */}
        <Card className="overflow-hidden">
          <CardHeader
            icon="play"
            title="Execution controls"
            description="Select an ingestion source or run against existing patient intake records."
          />
          <div className="p-5">
            <div className="grid grid-cols-1 items-end gap-4 md:grid-cols-3">
              <div className="md:col-span-2">
                <label className="label" htmlFor="pipeline-source">
                  Source document / input stream
                </label>
                <select
                  id="pipeline-source"
                  value={selectedDoc}
                  onChange={(e) => setSelectedDoc(e.target.value)}
                  disabled={running}
                  className="select"
                >
                  <option value="">
                    Full ingestion: synchronize patient intake & clinical records
                  </option>
                  {docs.map((d) => (
                    <option key={d.id} value={d.id}>
                      {d.filename} ({d.document_type || "clinical document"})
                    </option>
                  ))}
                </select>
              </div>

              <Button
                variant="primary"
                onClick={run}
                disabled={running}
                loading={running}
                icon={running ? undefined : "play"}
                className="h-10 w-full"
              >
                {running
                  ? `Executing pipeline (${elapsed}s)...`
                  : result
                  ? "Run pipeline again"
                  : "Run pipeline"}
              </Button>
            </div>

            {running && (
              <div className="mt-4 flex flex-wrap items-center justify-between gap-2 rounded-lg border border-accent-border bg-accent-soft px-4 py-3 text-xs text-accent">
                <span className="flex items-center gap-2">
                  <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-accent" />
                  Running multi-stage pipeline: OCR extraction, timeline synthesis and clinical narrative generation.
                </span>
                <span className="font-mono font-semibold num">{elapsed}s elapsed</span>
              </div>
            )}
          </div>
        </Card>

        {err && <ErrorBanner message={err} onRetry={run} />}

        {/* Stage progress */}
        <section>
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold text-ink">Pipeline stages</h2>
            {result && (
              <Badge tone="success">
                <Icon name="check-circle" className="w-3 h-3" />
                Completed · {result.stage}
              </Badge>
            )}
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {PIPELINE_STAGES.map((st, idx) => {
              const isCompleted = result !== null || (running && activeStageIndex > idx);
              const isCurrent = running && activeStageIndex === idx;
              const isErrored = !running && err && activeStageIndex === idx;

              return (
                <div
                  key={st.id}
                  className={cx(
                    "rounded-card border p-4 transition-colors",
                    isCurrent
                      ? "border-accent-border bg-accent-soft/70 ring-1 ring-accent/30"
                      : isCompleted
                      ? "border-success-border bg-success-soft/40"
                      : isErrored
                      ? "border-danger-border bg-danger-soft/50"
                      : "border-line bg-surface"
                  )}
                >
                  <div className="mb-2 flex items-center justify-between gap-2">
                    <span className="text-[10px] font-semibold uppercase tracking-wider text-ink-subtle">
                      Stage {idx + 1}
                    </span>
                    {isCurrent ? (
                      <Badge tone="accent">Running</Badge>
                    ) : isCompleted ? (
                      <span className="flex h-5 w-5 items-center justify-center rounded-full bg-success text-white">
                        <Icon name="check" className="w-3 h-3" strokeWidth={2.5} />
                      </span>
                    ) : (
                      <span className="h-1.5 w-1.5 rounded-full bg-line-strong" />
                    )}
                  </div>
                  <div className="text-[13px] font-semibold text-ink">{st.name}</div>
                  <div className="mt-1 text-[11px] leading-snug text-ink-muted">{st.desc}</div>
                </div>
              );
            })}
          </div>
        </section>

        {/* Results */}
        {result && (
          <div className="space-y-6">
            <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
              <Card className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Pipeline outcome</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-lg font-semibold capitalize tracking-tight text-ink">
                    {result.stage}
                  </span>
                  <Badge tone="success">Ready</Badge>
                </div>
                <div className="mt-1 text-[11px] text-ink-subtle">Audit log recorded</div>
              </Card>

              <Card className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">Clinical timeline</div>
                <div className="mt-1.5 text-lg font-semibold tracking-tight text-ink num">
                  {result.timeline_count ?? 0}{" "}
                  <span className="text-xs font-medium text-ink-muted">events</span>
                </div>
                <Link
                  href={"/clinician/" + patientId + "/timeline"}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  View timeline
                  <Icon name="chevron-right" className="w-3 h-3" />
                </Link>
              </Card>

              <Card className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">AI clinical draft</div>
                <div className="mt-1.5 text-lg font-semibold tracking-tight text-ink">
                  Version {result.draft_version ?? 1}
                </div>
                <Link
                  href={"/clinician/" + patientId + "/summary"}
                  className="mt-1 inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                >
                  Open in summary
                  <Icon name="chevron-right" className="w-3 h-3" />
                </Link>
              </Card>

              <Card className="px-4 py-3.5">
                <div className="text-xs font-medium text-ink-muted">FHIR R4 bundle</div>
                <div className="mt-1.5 flex items-center gap-2">
                  <span className="text-lg font-semibold tracking-tight text-ink num">
                    {result.fhir.validation?.entries ?? result.fhir.resource_types.length}{" "}
                    <span className="text-xs font-medium text-ink-muted">entries</span>
                  </span>
                  <Badge tone={result.fhir.validation?.valid ? "success" : "warning"}>
                    {result.fhir.validation?.valid ? "Valid" : "Pending"}
                  </Badge>
                </div>
                <div className="mt-1 text-[11px] text-ink-subtle">Interoperability standard</div>
              </Card>
            </div>

            {/* AI narrative preview */}
            {result.narrative && (
              <Card className="overflow-hidden">
                <CardHeader
                  icon="file-text"
                  title={`Generated clinical note · v${result.draft_version ?? 1}`}
                  description="Prepared for clinician review. Only approved notes are committed to the official record."
                  action={
                    <ButtonLink
                      href={"/clinician/" + patientId + "/summary"}
                      size="sm"
                      variant="primary"
                    >
                      Review & approve
                    </ButtonLink>
                  }
                />
                <div className="p-5">
                  <div className="max-h-96 overflow-y-auto whitespace-pre-wrap rounded-lg border border-line bg-surface-muted/30 p-4 text-[13px] leading-6 text-ink">
                    {result.narrative}
                  </div>
                </div>
              </Card>
            )}

            {/* Alerts */}
            {result.alerts && result.alerts.length > 0 ? (
              <div className="rounded-card border border-danger-border bg-danger-soft/60 p-4">
                <div className="flex items-center gap-2 text-sm font-semibold text-danger">
                  <Icon name="alert-triangle" className="w-4 h-4" />
                  Safety alerts identified ({result.alerts.length})
                </div>
                <ul className="mt-2.5 space-y-1.5 text-xs">
                  {result.alerts.map((a) => (
                    <li key={a.rule_id} className="flex items-center gap-2 text-ink">
                      <Badge tone="danger">{a.severity}</Badge>
                      <span className="font-medium">{a.name}</span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : (
              <div className="flex items-center gap-2 rounded-lg border border-success-border bg-success-soft px-4 py-3 text-xs font-medium text-success">
                <Icon name="check-circle" className="w-4 h-4 shrink-0" />
                Clinical safety screen: no immediate contraindication or adverse drug interaction flags detected.
              </div>
            )}

            {/* Log + FHIR */}
            <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
              <Card className="overflow-hidden">
                <CardHeader
                  icon="list"
                  title="Execution log"
                  action={
                    <span className="text-[11px] text-ink-subtle num">
                      {result.log.length} steps
                    </span>
                  }
                />
                <ol className="max-h-[420px] space-y-2.5 overflow-y-auto p-5">
                  {result.log.map((line, i) => (
                    <li key={i} className="flex items-start gap-2.5 text-xs">
                      <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-success-soft font-mono text-[10px] font-semibold text-success">
                        {i + 1}
                      </span>
                      <span className="break-words font-mono leading-relaxed text-ink-muted">
                        {line}
                      </span>
                    </li>
                  ))}
                </ol>
              </Card>

              <Card className="overflow-hidden">
                <CardHeader
                  icon="server"
                  title="FHIR R4 bundle composition"
                  action={
                    <Badge tone={result.fhir.validation?.valid ? "success" : "warning"}>
                      {result.fhir.validation?.valid ? "Schema valid" : "Needs validation"}
                    </Badge>
                  }
                />
                <div className="space-y-4 p-5">
                  <div>
                    <p className="mb-2 text-xs text-ink-muted">
                      Standardized FHIR R4 resource instances included in the generated bundle:
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {result.fhir.resource_types.map((type, i) => (
                        <Badge key={i} mono>
                          {type}
                        </Badge>
                      ))}
                    </div>
                  </div>

                  {result.summary_sections && result.summary_sections.length > 0 && (
                    <div className="border-t border-line pt-4">
                      <div className="mb-2 text-xs font-semibold text-ink">
                        Structured clinical sections
                      </div>
                      <div className="space-y-1.5">
                        {result.summary_sections.map((s) => (
                          <DataRow key={s.key} label={s.title}>
                            <span className="num font-mono text-[11px]">
                              {s.item_count} items
                            </span>
                          </DataRow>
                        ))}
                      </div>
                    </div>
                  )}

                  {result.fhir.validation && result.fhir.validation.issues?.length > 0 && (
                    <div className="border-t border-line pt-4">
                      <div className="mb-1.5 text-xs font-semibold text-warning">
                        Validation issues
                      </div>
                      <ul className="list-inside list-disc space-y-1 text-[11px] text-ink-muted">
                        {result.fhir.validation.issues.map((issue, i) => (
                          <li key={i}>{issue}</li>
                        ))}
                      </ul>
                    </div>
                  )}
                </div>
              </Card>
            </div>
          </div>
        )}
      </main>
    </ClinicalShell>
  );
}
