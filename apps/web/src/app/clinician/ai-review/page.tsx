"use client";
import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Button,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  PageHeader,
  cx,
} from "@/components/ui";

type AiDraft = {
  draft_id: string;
  patient_id: string;
  synthetic_id: string;
  version: number;
  status: string;
  actor: string;
  model_note: string;
  generated_at: string;
  preview: string;
};

type Grouped = {
  patient_id: string;
  synthetic_id: string;
  drafts: AiDraft[];
  latest: AiDraft;
};

export default function AiReviewPage() {
  const [drafts, setDrafts] = useState<AiDraft[]>([]);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [showHistory, setShowHistory] = useState<Record<string, boolean>>({});
  const [filter, setFilter] = useState<"pending" | "all">("pending");

  async function load() {
    setErr(null);
    setLoading(true);
    try {
      const r = await fetch("/api/v1/ai/queue");
      if (!r.ok) throw new Error(await r.text());
      setDrafts(await r.json());
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  async function decide(draftId: string, action: "approve" | "reject") {
    setBusyId(draftId);
    try {
      const r = await fetch("/api/v1/ai/drafts/" + draftId + "/decision", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action, actor: "clinician" }),
      });
      if (!r.ok) throw new Error(await r.text());
      setDrafts((prev) => prev.filter((d) => d.draft_id !== draftId));
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setBusyId(null);
    }
  }

  useEffect(() => {
    load();
  }, []);

  const groups: Grouped[] = useMemo(() => {
    const byPatient: Record<string, AiDraft[]> = {};
    for (const d of drafts) {
      if (!byPatient[d.patient_id]) byPatient[d.patient_id] = [];
      byPatient[d.patient_id].push(d);
    }
    const arr: Grouped[] = Object.entries(byPatient).map(([pid, list]) => {
      list.sort((a, b) => b.version - a.version);
      return {
        patient_id: pid,
        synthetic_id: list[0].synthetic_id,
        drafts: list,
        latest: list[0],
      };
    });
    arr.sort(
      (a, b) =>
        new Date(b.latest.generated_at).getTime() -
        new Date(a.latest.generated_at).getTime()
    );
    return arr;
  }, [drafts]);

  const pendingCount = groups.filter((g) => g.latest.status === "ai_generated").length;
  const approvedCount = groups.filter((g) => g.latest.status === "approved").length;
  const totalVersions = drafts.length;

  const filtered = useMemo(() => {
    if (filter === "all") return groups;
    return groups.filter((g) => g.latest.status === "ai_generated");
  }, [groups, filter]);

  function toggleHistory(pid: string) {
    setShowHistory((prev) => ({ ...prev, [pid]: !prev[pid] }));
  }

  function statusBadge(status: string) {
    if (status === "approved") return <Badge tone="success">Approved</Badge>;
    if (status === "edited") return <Badge tone="warning">Edited</Badge>;
    if (status === "rejected") return <Badge>Rejected</Badge>;
    return <Badge tone="accent">Pending review</Badge>;
  }

  return (
    <ClinicalShell active="ai-review">
      <div className="mx-auto max-w-5xl space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          title="AI Review Queue"
          description="AI-generated clinical notes awaiting clinician sign-off. Notes are generated locally from intake responses and uploaded documents."
          actions={
            <Button icon="refresh" onClick={load} disabled={loading}>
              Refresh
            </Button>
          }
        />

        {err && <ErrorBanner message={err} onRetry={load} />}

        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="inline-flex rounded-lg border border-line bg-surface p-0.5">
            {(
              [
                { key: "pending", label: `Pending (${pendingCount})` },
                { key: "all", label: `All (${groups.length})` },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                onClick={() => setFilter(t.key)}
                className={cx(
                  "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                  filter === t.key
                    ? "bg-accent text-white"
                    : "text-ink-muted hover:text-ink"
                )}
              >
                {t.label}
              </button>
            ))}
          </div>
          <div className="flex items-center gap-3 text-xs text-ink-muted num">
            <span>{groups.length} patients</span>
            <span className="text-line-strong">·</span>
            <span>{totalVersions} versions</span>
            <span className="text-line-strong">·</span>
            <span className="text-success">{approvedCount} approved</span>
          </div>
        </div>

        {loading ? (
          <LoadingState label="Loading queue..." />
        ) : filtered.length === 0 ? (
          <EmptyState
            className="bg-surface"
            icon={filter === "pending" ? "check-circle" : "brain"}
            title={
              filter === "pending"
                ? "No summaries awaiting review"
                : "No summaries yet"
            }
            description={
              filter === "pending"
                ? "All AI-generated summaries have been reviewed."
                : "Generate a summary from a patient chart to see it here."
            }
          />
        ) : (
          <div className="space-y-4">
            {filtered.map((g) => {
              const showHist = showHistory[g.patient_id];
              const busy = busyId === g.latest.draft_id;
              const isApproved = g.latest.status === "approved";

              return (
                <Card key={g.patient_id} className="overflow-hidden">
                  <div className="flex flex-wrap items-start justify-between gap-4 px-5 py-4">
                    <div className="flex min-w-0 items-start gap-3">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-soft text-xs font-semibold text-accent">
                        {(g.synthetic_id || "PT").replace(/^SYN-/, "").slice(-2).toUpperCase()}
                      </span>
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-mono text-sm font-semibold text-ink">
                            {g.synthetic_id}
                          </span>
                          {statusBadge(g.latest.status)}
                          <Badge mono>v{g.latest.version}</Badge>
                          {g.drafts.length > 1 && (
                            <button
                              onClick={() => toggleHistory(g.patient_id)}
                              className="text-[11px] font-medium text-ink-muted hover:text-ink hover:underline"
                            >
                              {showHist
                                ? "Hide older versions"
                                : `${g.drafts.length - 1} older version${g.drafts.length > 2 ? "s" : ""}`}
                            </button>
                          )}
                        </div>
                        <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-ink-subtle">
                          <span>{new Date(g.latest.generated_at).toLocaleString()}</span>
                          <span>·</span>
                          <span className="font-mono">{g.latest.model_note}</span>
                        </div>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      <Link
                        href={`/clinician/${g.patient_id}/summary`}
                        className="inline-flex h-8 items-center gap-1.5 rounded-lg border border-line-strong bg-surface px-2.5 text-xs font-medium text-ink transition-colors hover:bg-surface-muted"
                      >
                        Open patient
                        <Icon name="chevron-right" className="w-3 h-3" />
                      </Link>
                      {!isApproved && (
                        <>
                          <Button
                            size="sm"
                            variant="primary"
                            icon="check"
                            loading={busy}
                            disabled={busy}
                            onClick={() => decide(g.latest.draft_id, "approve")}
                            className="!bg-success !border-success hover:!bg-[#0B6550]"
                          >
                            Approve
                          </Button>
                          <Button
                            size="sm"
                            variant="secondary"
                            disabled={busy}
                            onClick={() => decide(g.latest.draft_id, "reject")}
                          >
                            Reject
                          </Button>
                        </>
                      )}
                      {isApproved && (
                        <Badge tone="success">
                          <Icon name="check" className="w-3 h-3" /> Approved
                        </Badge>
                      )}
                    </div>
                  </div>

                  <div className="px-5 pb-5">
                    <div
                      className={cx(
                        "rounded-lg border px-4 py-3.5",
                        isApproved
                          ? "border-success-border bg-success-soft/40"
                          : "border-line bg-surface-muted/40"
                      )}
                    >
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                        Latest version preview
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-[13px] leading-6 text-ink">
                        {g.latest.preview}
                      </pre>
                    </div>
                  </div>

                  {showHist && g.drafts.length > 1 && (
                    <div className="border-t border-line bg-surface-muted/30 px-5 py-4">
                      <div className="mb-3 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                        Older versions ({g.drafts.length - 1})
                      </div>
                      <ul className="space-y-3">
                        {g.drafts.slice(1).map((d) => (
                          <li key={d.draft_id} className="flex items-start gap-3">
                            <Badge mono>v{d.version}</Badge>
                            <div className="min-w-0 flex-1">
                              <div className="text-[11px] text-ink-subtle">
                                {new Date(d.generated_at).toLocaleString()} ·{" "}
                                <span className="font-mono">{d.model_note}</span>
                              </div>
                              <p className="mt-1 line-clamp-2 text-xs text-ink-muted">
                                {d.preview.slice(0, 200)}
                              </p>
                            </div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </Card>
              );
            })}
          </div>
        )}

        {!loading && filtered.length > 0 && (
          <p className="text-center text-xs text-ink-subtle">
            {filtered.length} patient{filtered.length === 1 ? "" : "s"} in queue
            {filter === "pending" && approvedCount > 0 && (
              <> · {approvedCount} already approved</>
            )}
          </p>
        )}
      </div>
    </ClinicalShell>
  );
}
