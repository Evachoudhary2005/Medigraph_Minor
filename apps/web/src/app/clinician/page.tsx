"use client";
import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  ButtonLink,
  Card,
  CardHeader,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  SearchInput,
  StatCard,
} from "@/components/ui";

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

function timeAgo(iso: string) {
  const t = new Date(iso).getTime();
  if (isNaN(t)) return "";
  const sec = Math.max(0, Math.floor((Date.now() - t) / 1000));
  if (sec < 60) return "just now";
  if (sec < 3600) return `${Math.floor(sec / 60)}m ago`;
  if (sec < 86400) return `${Math.floor(sec / 3600)}h ago`;
  return `${Math.floor(sec / 86400)}d ago`;
}

export default function ClinicalDashboard() {
  const [patients, setPatients] = useState<PatientStats[]>([]);
  const [aiQueue, setAiQueue] = useState<AiDraft[]>([]);
  const [audit, setAudit] = useState<AuditEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [search, setSearch] = useState("");

  async function load() {
    setLoading(true);
    setErr(null);
    try {
      const [pRes, aRes, lRes] = await Promise.all([
        fetch("/api/v1/patients/stats").then((r) => (r.ok ? r.json() : [])),
        fetch("/api/v1/ai/queue").then((r) => (r.ok ? r.json() : [])),
        fetch("/api/v1/consents/audit?limit=10").then((r) => (r.ok ? r.json() : [])),
      ]);
      setPatients(Array.isArray(pRes) ? pRes : []);
      setAiQueue(Array.isArray(aRes) ? aRes : []);
      setAudit(Array.isArray(lRes) ? lRes : []);
    } catch {
      setErr("Could not connect to the local clinic API. Make sure the backend is running.");
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const totals = useMemo(() => {
    return patients.reduce(
      (acc, p) => ({
        patients: acc.patients + 1,
        documents: acc.documents + (p.stats?.documents || 0),
        needs_review: acc.needs_review + (p.stats?.needs_review || 0),
      }),
      { patients: 0, documents: 0, needs_review: 0 }
    );
  }, [patients]);

  const pendingAi = useMemo(
    () => aiQueue.filter((d) => d.status === "ai_generated"),
    [aiQueue]
  );

  const filteredPatients = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return patients;
    return patients.filter(
      (p) =>
        (p.synthetic_id || "").toLowerCase().includes(q) ||
        (p.id || "").toLowerCase().includes(q) ||
        (p.preferred_language || "").toLowerCase().includes(q)
    );
  }, [patients, search]);

  return (
    <ClinicalShell active="patients">
      <div className="mx-auto max-w-[1400px] px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        <PageHeader
          title="Patients"
          description="Clinical records, AI summaries and document review in one workspace."
          actions={
            <ButtonLink href="/intake" variant="primary" icon="plus">
              New Intake
            </ButtonLink>
          }
        />

        {err && <ErrorBanner message={err} onRetry={load} />}

        <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
          <StatCard
            label="Registered patients"
            value={totals.patients}
            hint="Active local records"
            icon="users"
          />
          <StatCard
            label="Pending AI summaries"
            value={pendingAi.length}
            hint="Awaiting clinician sign-off"
            tone="accent"
            icon="brain"
          />
          <StatCard
            label="Documents indexed"
            value={totals.documents}
            hint="OCR extracted on-premises"
            icon="file-text"
          />
          <StatCard
            label="Needs review"
            value={totals.needs_review}
            hint="Timeline facts to verify"
            tone={totals.needs_review > 0 ? "warning" : "default"}
            icon="alert-triangle"
          />
        </div>

        <div className="grid grid-cols-1 gap-6 xl:grid-cols-[minmax(0,1fr)_340px]">
          {/* Patient directory */}
          <Card className="overflow-hidden">
            <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
              <div>
                <h2 className="text-sm font-semibold text-ink">Patient directory</h2>
                <p className="mt-0.5 text-xs text-ink-muted">
                  Select a patient to open their chart.
                </p>
              </div>
              <SearchInput
                value={search}
                onChange={setSearch}
                placeholder="Search ID or language..."
                className="sm:w-64"
              />
            </div>

            {loading ? (
              <LoadingState label="Loading patient records..." />
            ) : filteredPatients.length === 0 ? (
              <div className="p-5">
                <EmptyState
                  icon="users"
                  title={search ? "No matching patients" : "No patients yet"}
                  description={
                    search
                      ? "Try a different synthetic ID or language."
                      : "Register a patient through the intake flow to see them here."
                  }
                  action={
                    !search && (
                      <ButtonLink href="/intake" variant="primary" size="sm" icon="plus">
                        Start intake
                      </ButtonLink>
                    )
                  }
                />
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="table-base min-w-[720px]">
                  <thead>
                    <tr>
                      <th>Patient</th>
                      <th>Language</th>
                      <th className="text-right">Events</th>
                      <th className="text-right">Docs</th>
                      <th>Review</th>
                      <th className="text-right">Actions</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredPatients.map((p) => {
                      const target = encodeURIComponent(p.synthetic_id || p.id);
                      const needs = p.stats?.needs_review || 0;
                      return (
                        <tr key={p.id} className="group">
                          <td>
                            <Link
                              href={`/clinician/${target}`}
                              className="flex items-center gap-3"
                            >
                              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-[11px] font-semibold text-accent">
                                {(p.synthetic_id || "PT").replace(/^SYN-/, "").slice(-2).toUpperCase()}
                              </span>
                              <span>
                                <span className="block text-[13px] font-semibold text-ink group-hover:text-accent">
                                  {p.synthetic_id}
                                </span>
                                <span className="block font-mono text-[11px] text-ink-subtle">
                                  {p.id.slice(0, 8)}…
                                </span>
                              </span>
                            </Link>
                          </td>
                          <td>
                            <Badge mono>{p.preferred_language?.toUpperCase() || "EN"}</Badge>
                          </td>
                          <td className="num text-right text-[13px] text-ink-muted">
                            {p.stats?.timeline_events || 0}
                          </td>
                          <td className="num text-right text-[13px] text-ink-muted">
                            {p.stats?.documents || 0}
                          </td>
                          <td>
                            {needs > 0 ? (
                              <Badge tone="warning">{needs} to review</Badge>
                            ) : (
                              <Badge tone="success">
                                <Icon name="check" className="w-3 h-3" /> Clear
                              </Badge>
                            )}
                          </td>
                          <td>
                            <div className="flex items-center justify-end gap-1">
                              <Link
                                href={`/clinician/${target}`}
                                className="inline-flex h-7 items-center gap-1 rounded-md bg-accent px-2.5 text-xs font-medium text-white transition-colors hover:bg-accent-hover"
                              >
                                Open
                                <Icon name="chevron-right" className="w-3 h-3" />
                              </Link>
                              <a
                                href={`/api/v1/summary/${p.id}/pdf`}
                                target="_blank"
                                rel="noreferrer"
                                title="Summary PDF"
                                aria-label={`Summary PDF for ${p.synthetic_id}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                              >
                                <Icon name="file-text" className="w-3.5 h-3.5" />
                              </a>
                              <a
                                href={`/api/v1/patients/${p.id}/prescription/pdf`}
                                download
                                title="Prescription PDF"
                                aria-label={`Prescription PDF for ${p.synthetic_id}`}
                                className="inline-flex h-7 w-7 items-center justify-center rounded-md border border-line text-ink-muted transition-colors hover:bg-surface-muted hover:text-ink"
                              >
                                <Icon name="download" className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>

          {/* Right rail */}
          <div className="space-y-6">
            <Card>
              <CardHeader
                title="AI review queue"
                icon="brain"
                action={
                  <Link
                    href="/clinician/ai-review"
                    className="text-xs font-medium text-accent hover:underline"
                  >
                    View all
                  </Link>
                }
              />
              <div className="p-3">
                {pendingAi.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-ink-muted">
                    No AI drafts awaiting sign-off.
                  </p>
                ) : (
                  <div className="space-y-1">
                    {pendingAi.slice(0, 5).map((d) => (
                      <Link
                        key={d.draft_id}
                        href="/clinician/ai-review"
                        className="flex items-center justify-between gap-3 rounded-lg px-2.5 py-2 transition-colors hover:bg-surface-muted"
                      >
                        <div className="min-w-0">
                          <div className="text-[13px] font-medium text-ink">
                            {d.synthetic_id}
                          </div>
                          <div className="text-[11px] text-ink-subtle">
                            Draft v{d.version} · {timeAgo(d.generated_at)}
                          </div>
                        </div>
                        <Icon name="chevron-right" className="w-4 h-4 shrink-0 text-ink-subtle" />
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            </Card>

            <Card>
              <CardHeader title="Recent activity" icon="history" />
              <div className="p-3">
                {audit.length === 0 ? (
                  <p className="px-2 py-4 text-xs text-ink-muted">
                    No activity recorded yet.
                  </p>
                ) : (
                  <div className="space-y-2.5">
                    {audit.slice(0, 6).map((a) => (
                      <div key={a.id} className="flex gap-2.5 px-2">
                        <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-line-strong" />
                        <div className="min-w-0 flex-1">
                          <div className="truncate text-xs font-medium text-ink">
                            {a.action}
                          </div>
                          <div className="text-[11px] text-ink-subtle">
                            {a.actor} · {timeAgo(a.created_at)}
                          </div>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </Card>
          </div>
        </div>
      </div>
    </ClinicalShell>
  );
}
