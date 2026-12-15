"use client";
import { useEffect, useMemo, useState } from "react";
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
  PageHeader,
  cx,
} from "@/components/ui";

type Event = {
  id: string;
  event_date: string | null;
  kind: string;
  label: string;
  value: string;
  normalized: Record<string, any>;
  source: "document" | "intake" | "voice" | string;
  source_ref: string;
  source_excerpt: string;
  confidence: number;
  needs_review: boolean;
  verification_status: string;
  conflict_group: string | null;
};

type ApprovedSummary = {
  id: string;
  version: number;
  status: string;
  actor: string;
  notes: string;
  created_at: string;
  narrative: string;
  sections?: Array<{
    key: string;
    title: string;
    items: Array<{ event_id: string; text: string; confidence?: number }>;
  }>;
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

function humanizeLabel(raw: string): string {
  if (QUESTION_LABELS[raw]) return QUESTION_LABELS[raw];
  return raw
    .replace(/^q_/, "")
    .replace(/_/g, " ")
    .replace(/\b\w/g, (l) => l.toUpperCase());
}

function formatValue(val: any, labelKey?: string): string {
  if (!val) return "Not specified";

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
        if (str === "hypertension") return "Hypertension (High BP)";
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

  if (labelKey === "q_cc_severity") {
    if (lower === "1") return "Mild (Grade 1)";
    if (lower === "2") return "Moderate (Grade 2)";
    if (lower === "3") return "Severe (Grade 3)";
    if (lower === "4") return "Very Severe (Grade 4)";
  }

  if (lower === "sudden") return "Sudden onset";
  if (lower === "gradual") return "Gradual onset";
  if (lower === "never") return "Never smoker";
  if (lower === "occasional") return "Occasional use";
  if (lower === "no") return "No known allergies (NKDA)";
  if (lower === "yes") return "Yes (Confirmed)";

  return str.charAt(0).toUpperCase() + str.slice(1);
}

function formatDate(iso: string | null): string {
  if (!iso) return "Undated Record";
  try {
    const d = new Date(iso);
    return d.toLocaleDateString("en-US", {
      year: "numeric",
      month: "long",
      day: "numeric",
    });
  } catch {
    return iso;
  }
}

const SOURCE_TAGS: Record<string, { label: string; tone: "accent" | "purple" | "warning" }> = {
  intake: { label: "Patient intake", tone: "accent" },
  document: { label: "Clinical document", tone: "purple" },
  voice: { label: "Voice transcript", tone: "warning" },
};

export default function TimelinePage({ params }: { params: { patientId: string } }) {
  const patientId = params.patientId;
  const [events, setEvents] = useState<Event[]>([]);
  const [approvedSummary, setApprovedSummary] = useState<ApprovedSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [summaryLoading, setSummaryLoading] = useState(true);
  const [rebuilding, setRebuilding] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);
  const [sourceFilter, setSourceFilter] = useState<Record<string, boolean>>({
    document: true,
    intake: true,
    voice: true,
  });

  async function loadTimeline() {
    setErr(null);
    try {
      const r = await fetch("/api/v1/timeline?patient_id=" + patientId);
      if (!r.ok) throw new Error(await r.text());
      const j = await r.json();
      setEvents(j || []);
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  async function loadApprovedSummary() {
    setSummaryLoading(true);
    try {
      const r = await fetch("/api/v1/summary/" + patientId + "/drafts");
      if (!r.ok) {
        setApprovedSummary(null);
        return;
      }
      const list = await r.json();
      // Only select the latest draft that is explicitly APPROVED by the clinician
      const approvedMeta = (list || []).find((d: any) => d.status === "approved");
      if (approvedMeta) {
        const fullR = await fetch("/api/v1/summary/drafts/" + approvedMeta.id);
        if (fullR.ok) {
          const full = await fullR.json();
          let narrative = "";
          for (const s of full.sections || []) {
            for (const it of s.items || []) {
              if (it.text) {
                narrative = narrative ? narrative + "\n\n" + it.text : it.text;
              }
            }
          }
          setApprovedSummary({ ...full, narrative });
        } else {
          setApprovedSummary(null);
        }
      } else {
        setApprovedSummary(null);
      }
    } catch {
      setApprovedSummary(null);
    } finally {
      setSummaryLoading(false);
    }
  }

  async function loadAll() {
    await Promise.all([loadTimeline(), loadApprovedSummary()]);
  }

  async function rebuild() {
    setRebuilding(true);
    setErr(null);
    setSuccessMsg(null);
    try {
      const r = await fetch("/api/v1/timeline/build/" + patientId, { method: "POST" });
      if (!r.ok) throw new Error(await r.text());
      const data = await r.json();
      setSuccessMsg(
        `Timeline synchronized (${data.count} clinical records mapped).`
      );
      await loadAll();
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setRebuilding(false);
    }
  }

  useEffect(() => {
    loadAll();
    /* eslint-disable-next-line */
  }, [patientId]);

  const filtered = useMemo(() => {
    return events.filter((e) => {
      if (sourceFilter[e.source] === false) return false;
      return true;
    });
  }, [events, sourceFilter]);

  const sourceCounts = useMemo(() => {
    const counts: Record<string, number> = { document: 0, intake: 0, voice: 0 };
    for (const e of events) {
      if (counts[e.source] !== undefined) counts[e.source] += 1;
    }
    return counts;
  }, [events]);

  // Group events by encounter date
  const grouped = useMemo(() => {
    const byDate = new Map<string, Event[]>();
    for (const e of filtered) {
      const key = e.event_date ? e.event_date.slice(0, 10) : "undated";
      if (!byDate.has(key)) byDate.set(key, []);
      byDate.get(key)!.push(e);
    }
    return Array.from(byDate.entries()).sort((a, b) => {
      if (a[0] === "undated") return 1;
      if (b[0] === "undated") return -1;
      return b[0].localeCompare(a[0]);
    });
  }, [filtered]);

  return (
    <ClinicalShell active="patients">
      <ClinicianHeader patientId={patientId} activeTab="timeline" />

      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8 print:max-w-none print:p-0">
        <PageHeader
          title="Clinical Timeline"
          description="Longitudinal encounter records ordered by date, with provenance and clinician-approved summary."
          actions={
            <div className="flex items-center gap-2 print:hidden">
              <Button icon="printer" onClick={() => window.print()}>
                Print report
              </Button>
              <Button
                variant="primary"
                icon="refresh"
                loading={rebuilding}
                disabled={rebuilding}
                onClick={rebuild}
              >
                {rebuilding ? "Syncing..." : "Rebuild timeline"}
              </Button>
            </div>
          }
        />

        <div className="flex flex-wrap items-center gap-2 text-xs print:hidden">
          <Badge>
            <span className="num font-semibold text-ink">{events.length}</span> documented records
          </Badge>
          <Badge>
            <span className="num font-semibold text-ink">{grouped.length}</span> encounter dates
          </Badge>
          {approvedSummary && (
            <Badge tone="success">
              <Icon name="check" className="w-3 h-3" />
              Clinician approved summary · v{approvedSummary.version}
            </Badge>
          )}
        </div>

        {successMsg && (
          <div className="flex items-center justify-between gap-3 rounded-lg border border-success-border bg-success-soft px-4 py-3 text-xs font-medium text-success">
            <span className="flex items-center gap-2">
              <Icon name="check-circle" className="w-4 h-4 shrink-0" />
              {successMsg}
            </span>
            <button
              type="button"
              onClick={() => setSuccessMsg(null)}
              className="rounded p-0.5 hover:bg-success/10"
              aria-label="Dismiss"
            >
              <Icon name="x" className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {err && <ErrorBanner message={err} onRetry={loadAll} />}

        {/* Clinician-approved summary */}
        <Card className="overflow-hidden">
          <CardHeader
            icon="check-circle"
            title="Executive clinical summary"
            description={
              approvedSummary
                ? `Approved by ${approvedSummary.actor || "clinician"} · ${new Date(
                    approvedSummary.created_at
                  ).toLocaleDateString()}`
                : "Only clinician-approved summaries appear in the official timeline report."
            }
            action={
              approvedSummary ? (
                <Badge tone="success">Approved · v{approvedSummary.version}</Badge>
              ) : (
                <Badge tone="warning">Pending approval</Badge>
              )
            }
          />

          {summaryLoading ? (
            <LoadingState label="Loading approved summary..." />
          ) : approvedSummary ? (
            <div className="space-y-4 p-5">
              <div className="whitespace-pre-line rounded-lg border border-line bg-surface-muted/40 p-4 text-[13px] leading-6 text-ink">
                {approvedSummary.narrative}
              </div>
              <div className="flex flex-wrap items-center justify-between gap-3">
                {approvedSummary.notes ? (
                  <p className="text-[11px] text-ink-subtle">
                    Metadata: {approvedSummary.notes}
                  </p>
                ) : (
                  <span />
                )}
                <div className="flex items-center gap-2 print:hidden">
                  <ButtonLink
                    href={"/api/v1/summary/" + patientId + "/pdf"}
                    target="_blank"
                    rel="noreferrer"
                    size="sm"
                    variant="secondary"
                    icon="download"
                  >
                    Download PDF
                  </ButtonLink>
                  <ButtonLink
                    href={"/clinician/" + patientId + "/summary"}
                    size="sm"
                    variant="primary"
                  >
                    Open summary
                  </ButtonLink>
                </div>
              </div>
            </div>
          ) : (
            <div className="p-5">
              <EmptyState
                icon="lock"
                title="No clinician-approved summary on record"
                description="Per patient-safety protocol, unreviewed AI drafts are not rendered in the official timeline report until a clinician approves them."
                action={
                  <div className="flex flex-wrap items-center justify-center gap-2 print:hidden">
                    <ButtonLink href="/clinician/ai-review" size="sm" variant="primary">
                      Open AI review queue
                    </ButtonLink>
                    <ButtonLink
                      href={"/clinician/" + patientId + "/summary"}
                      size="sm"
                      variant="secondary"
                    >
                      Review summary drafts
                    </ButtonLink>
                  </div>
                }
              />
            </div>
          )}
        </Card>

        {/* Chronological records */}
        <div className="space-y-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
            <div>
              <h2 className="text-base font-semibold tracking-tight text-ink">
                Chronological encounter records
              </h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                Structured findings, symptoms and documented medications ordered by date.
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2 print:hidden">
              <span className="text-[11px] font-medium text-ink-muted">Sources</span>
              {(["document", "intake", "voice"] as const).map((src) => (
                <label
                  key={src}
                  className={cx(
                    "inline-flex cursor-pointer select-none items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors",
                    sourceFilter[src]
                      ? "border-accent-border bg-accent-soft text-accent"
                      : "border-line bg-surface text-ink-muted hover:bg-surface-muted"
                  )}
                >
                  <input
                    type="checkbox"
                    checked={sourceFilter[src]}
                    onChange={(e) =>
                      setSourceFilter((prev) => ({ ...prev, [src]: e.target.checked }))
                    }
                    className="sr-only"
                  />
                  {SOURCE_TAGS[src].label}
                  <span className="num text-[10px] opacity-70">
                    {sourceCounts[src] ?? 0}
                  </span>
                </label>
              ))}
            </div>
          </div>

          {loading && (
            <Card>
              <LoadingState label="Loading chronological encounter records..." />
            </Card>
          )}

          {!loading && filtered.length === 0 && (
            <EmptyState
              className="bg-surface"
              icon="activity"
              title="No clinical encounter events"
              description="No events match the current source filters, or the timeline has not been built yet."
              action={
                <Button
                  size="sm"
                  variant="primary"
                  icon="refresh"
                  loading={rebuilding}
                  onClick={rebuild}
                >
                  Rebuild timeline
                </Button>
              }
            />
          )}

          {!loading && grouped.length > 0 && (
            <div className="space-y-5">
              {grouped.map(([date, dateEvents]) => {
                const intakeAnswers = dateEvents.filter((e) => e.kind === "intake_answer");
                const medications = dateEvents.filter((e) => e.kind === "medication");
                const otherRecords = dateEvents.filter(
                  (e) => e.kind !== "intake_answer" && e.kind !== "medication"
                );

                return (
                  <article key={date} className="card overflow-hidden">
                    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-surface-muted/50 px-5 py-3.5">
                      <div className="flex items-center gap-3">
                        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-line bg-surface text-ink-muted">
                          <Icon name="calendar" className="w-4 h-4" />
                        </span>
                        <div>
                          <h3 className="text-sm font-semibold text-ink">
                            {date === "undated"
                              ? "Undated encounter records"
                              : formatDate(date)}
                          </h3>
                          <p className="text-[11px] text-ink-subtle">
                            {dateEvents.length} documented finding
                            {dateEvents.length === 1 ? "" : "s"}
                          </p>
                        </div>
                      </div>

                      <div className="flex flex-wrap items-center gap-1.5">
                        {(["intake", "document", "voice"] as const)
                          .filter((s) => dateEvents.some((e) => e.source === s))
                          .map((s) => (
                            <Badge key={s} tone={SOURCE_TAGS[s].tone}>
                              {SOURCE_TAGS[s].label}
                            </Badge>
                          ))}
                      </div>
                    </div>

                    <div className="space-y-5 p-5">
                      {intakeAnswers.length > 0 && (
                        <section>
                          <h4 className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            <span className="h-1.5 w-1.5 rounded-full bg-accent" />
                            Patient-reported history & symptoms
                          </h4>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {intakeAnswers.map((e) => (
                              <div
                                key={e.id}
                                className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3"
                              >
                                <div className="text-[11px] font-medium text-ink-muted">
                                  {humanizeLabel(e.label)}
                                </div>
                                <div className="mt-1 text-[13px] font-medium leading-snug text-ink">
                                  {formatValue(e.value, e.label)}
                                </div>
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {medications.length > 0 && (
                        <section>
                          <h4 className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            <span className="h-1.5 w-1.5 rounded-full bg-success" />
                            Documented medications
                          </h4>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {medications.map((e) => (
                              <div
                                key={e.id}
                                className="rounded-lg border border-success-border/70 bg-success-soft/40 px-3.5 py-3"
                              >
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[13px] font-semibold text-ink">
                                    {e.label}
                                  </span>
                                  <Badge mono tone="success">
                                    {e.value || "Prescribed"}
                                  </Badge>
                                </div>
                                {e.source_excerpt && (
                                  <p className="mt-1.5 text-[11px] italic leading-5 text-ink-muted">
                                    &ldquo;{e.source_excerpt}&rdquo;
                                  </p>
                                )}
                                {e.normalized?.drug_class && (
                                  <p className="mt-1 text-[11px] font-medium text-success">
                                    {e.normalized.drug_class}
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}

                      {otherRecords.length > 0 && (
                        <section>
                          <h4 className="mb-2.5 flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-ink-muted">
                            <span className="h-1.5 w-1.5 rounded-full bg-[#5B3EA8]" />
                            Clinical observations & records
                          </h4>
                          <div className="grid gap-2.5 sm:grid-cols-2">
                            {otherRecords.map((e) => (
                              <div
                                key={e.id}
                                className="rounded-lg border border-line bg-surface-muted/30 px-3.5 py-3"
                              >
                                <div className="text-[11px] font-medium text-ink-muted">
                                  {humanizeLabel(e.label)}
                                </div>
                                <div className="mt-1 text-[13px] font-medium leading-snug text-ink">
                                  {formatValue(e.value, e.label)}
                                </div>
                                {e.needs_review && (
                                  <div className="mt-1.5">
                                    <Badge tone="warning">Needs review</Badge>
                                  </div>
                                )}
                                {e.source_excerpt && (
                                  <p className="mt-1.5 text-[11px] italic leading-5 text-ink-muted">
                                    Source: &ldquo;{e.source_excerpt}&rdquo;
                                  </p>
                                )}
                              </div>
                            ))}
                          </div>
                        </section>
                      )}
                    </div>
                  </article>
                );
              })}
            </div>
          )}
        </div>

        <footer className="border-t border-line pt-4 text-center text-[11px] text-ink-subtle">
          MediGraph longitudinal clinical record · Local verification architecture
        </footer>
      </main>
    </ClinicalShell>
  );
}
