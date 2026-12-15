"use client";
import { useEffect, useState } from "react";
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

type Entry = {
  id: string;
  actor: string;
  action: string;
  patient_id: string | null;
  resource_type: string | null;
  resource_id: string | null;
  details: Record<string, any>;
  created_at: string;
};

type Page = {
  page: number;
  page_size: number;
  total: number;
  total_pages: number;
  has_next: boolean;
  has_prev: boolean;
  entries: Entry[];
};

const ACTION_FILTERS = [
  { value: "", label: "All actions" },
  { value: "auth", label: "auth.*" },
  { value: "document", label: "document.*" },
  { value: "summary", label: "summary.*" },
  { value: "timeline", label: "timeline.*" },
  { value: "fhir", label: "fhir.*" },
  { value: "consent", label: "consent.*" },
];

export default function AuditLogPage() {
  const [data, setData] = useState<Page | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(20);
  const [actionFilter, setActionFilter] = useState("");
  const [expanded, setExpanded] = useState<Record<string, boolean>>({});

  async function load() {
    setErr(null);
    setLoading(true);
    try {
      const params = new URLSearchParams();
      params.set("page", String(page));
      params.set("page_size", String(pageSize));
      if (actionFilter) params.set("action", actionFilter);
      const r = await fetch("/api/v1/consents/audit/page?" + params.toString());
      if (r.status === 403 || r.status === 401) {
        window.location.href = "/clinician";
        return;
      }
      if (!r.ok) throw new Error(await r.text());
      setData(await r.json());
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [page, pageSize, actionFilter]);

  function toggle(id: string) {
    setExpanded((prev) => ({ ...prev, [id]: !prev[id] }));
  }

  return (
    <ClinicalShell active="admin-audit">
      <main className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <PageHeader
          title="Audit log"
          description="Every action is recorded with actor, resource, and details. Read-only."
          actions={
            <Button icon="refresh" onClick={load} loading={loading}>
              Refresh
            </Button>
          }
        />

        {err && <ErrorBanner message={err} onRetry={load} />}

        <Card className="overflow-hidden">
          <div className="flex flex-col gap-3 border-b border-line px-5 py-4 sm:flex-row sm:items-center sm:justify-between">
            <div>
              <h2 className="text-sm font-semibold text-ink">Recorded events</h2>
              <p className="mt-0.5 text-xs text-ink-muted">
                {data
                  ? `${data.total} entries · page ${data.page} of ${Math.max(
                      1,
                      data.total_pages
                    )}`
                  : "Loading recorded events..."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-medium text-ink-muted" htmlFor="audit-action">
                  Action
                </label>
                <select
                  id="audit-action"
                  value={actionFilter}
                  onChange={(e) => {
                    setActionFilter(e.target.value);
                    setPage(1);
                  }}
                  className="select h-8 w-36 py-1 text-xs"
                >
                  {ACTION_FILTERS.map((f) => (
                    <option key={f.value} value={f.value}>
                      {f.label}
                    </option>
                  ))}
                </select>
              </div>
              <div className="flex items-center gap-2">
                <label className="text-[11px] font-medium text-ink-muted" htmlFor="audit-page-size">
                  Page size
                </label>
                <select
                  id="audit-page-size"
                  value={pageSize}
                  onChange={(e) => {
                    setPageSize(Number(e.target.value));
                    setPage(1);
                  }}
                  className="select h-8 w-20 py-1 text-xs"
                >
                  <option value={10}>10</option>
                  <option value={20}>20</option>
                  <option value={50}>50</option>
                  <option value={100}>100</option>
                </select>
              </div>
            </div>
          </div>

          {loading && !data ? (
            <LoadingState label="Loading audit entries..." />
          ) : data && data.entries.length === 0 ? (
            <div className="p-5">
              <EmptyState
                icon="history"
                title="No entries match this filter"
                description="Try selecting a different action category or refresh the log."
              />
            </div>
          ) : data ? (
            <>
              <div className="overflow-x-auto">
                <table className="table-base min-w-[760px]">
                  <thead>
                    <tr>
                      <th>Action</th>
                      <th>Actor</th>
                      <th>Resource</th>
                      <th>Timestamp</th>
                      <th className="text-right">Details</th>
                    </tr>
                  </thead>
                  <tbody>
                    {data.entries.map((e) => (
                      <AuditRow
                        key={e.id}
                        entry={e}
                        expanded={!!expanded[e.id]}
                        onToggle={() => toggle(e.id)}
                      />
                    ))}
                  </tbody>
                </table>
              </div>

              <div className="flex items-center justify-between gap-3 border-t border-line px-5 py-3">
                <span className="text-xs text-ink-muted num">
                  Page {data.page} of {Math.max(1, data.total_pages)}
                </span>
                <div className="flex items-center gap-2">
                  <Button
                    size="sm"
                    icon="arrow-left"
                    disabled={!data.has_prev}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    size="sm"
                    disabled={!data.has_next}
                    onClick={() => setPage((p) => Math.min(data.total_pages, p + 1))}
                  >
                    Next
                  </Button>
                </div>
              </div>
            </>
          ) : null}
        </Card>
      </main>
    </ClinicalShell>
  );
}

function AuditRow({
  entry,
  expanded,
  onToggle,
}: {
  entry: Entry;
  expanded: boolean;
  onToggle: () => void;
}) {
  return (
    <>
      <tr>
        <td>
          <Badge mono>{entry.action}</Badge>
        </td>
        <td className="text-[13px] text-ink">{entry.actor}</td>
        <td className="text-xs text-ink-muted">
          {entry.resource_type ? (
            <span className="font-mono">
              {entry.resource_type}
              {entry.resource_id ? `/${entry.resource_id.slice(0, 8)}` : ""}
            </span>
          ) : (
            "—"
          )}
        </td>
        <td className="whitespace-nowrap text-xs text-ink-muted">
          {new Date(entry.created_at).toLocaleString()}
        </td>
        <td className="text-right">
          <button
            type="button"
            onClick={onToggle}
            className={cx(
              "inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium transition-colors",
              expanded
                ? "bg-surface-muted text-ink"
                : "text-accent hover:bg-surface-muted"
            )}
            aria-expanded={expanded}
          >
            {expanded ? "Hide" : "View"}
            <Icon
              name="chevron-down"
              className={cx("w-3 h-3 transition-transform", expanded && "rotate-180")}
            />
          </button>
        </td>
      </tr>
      {expanded && (
        <tr>
          <td colSpan={5} className="!bg-surface-muted/40 !py-0">
            <div className="px-4 py-3">
              <div className="mb-1.5 text-[10px] font-semibold uppercase tracking-wide text-ink-subtle">
                Event details
              </div>
              <pre className="max-h-64 overflow-auto rounded-lg border border-line bg-surface p-3 font-mono text-[11px] leading-5 text-ink-muted">
                {JSON.stringify(entry.details, null, 2)}
              </pre>
            </div>
          </td>
        </tr>
      )}
    </>
  );
}
