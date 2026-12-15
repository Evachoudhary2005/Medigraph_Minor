"use client";
import { useState } from "react";
import Icon from "@/components/ui/Icon";
import { Badge, Button, DataRow, Spinner } from "@/components/ui";

type HapiValidation = {
  available: boolean;
  valid: boolean;
  error_count: number;
  warning_count: number;
  info_count: number;
  issues: { severity: string; code: string; diagnostics: string; location: string[] }[];
  stderr?: string;
};

type FhirBundle = {
  id: string;
  resourceType: string;
  entry: { resource: { resourceType: string; id: string } }[];
};

type Validation = {
  valid: boolean;
  issues: string[];
  entries: number;
  profile: string;
};

type FhirExportResponse = {
  bundle: FhirBundle;
  validation: Validation;
  hapi_validation: HapiValidation | null;
};

export default function FhirPanel({ patientId }: { patientId: string }) {
  const [exporting, setExporting] = useState(false);
  const [data, setData] = useState<FhirExportResponse | null>(null);
  const [err, setErr] = useState<string | null>(null);

  async function run() {
    setErr(null);
    setExporting(true);
    setData(null);
    try {
      const r = await fetch("/api/v1/fhir/export/" + patientId + "?actor=clinician", {
        method: "POST",
      });
      if (!r.ok) throw new Error(await r.text());
      setData(await r.json());
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setExporting(false);
    }
  }

  function download() {
    if (!data) return;
    const blob = new Blob([JSON.stringify(data.bundle, null, 2)], { type: "application/fhir+json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "fhir-bundle-" + patientId.slice(0, 8) + ".json";
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <Button
          variant="primary"
          icon={exporting ? undefined : "server"}
          loading={exporting}
          disabled={exporting}
          onClick={run}
        >
          {exporting
            ? "Exporting (30-90s on first run)..."
            : data
            ? "Re-export & validate"
            : "Export to FHIR + HAPI validate"}
        </Button>
        {data && (
          <Button icon="download" onClick={download}>
            Download bundle.json
          </Button>
        )}
      </div>

      {err && (
        <div className="flex items-start gap-2 rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger">
          <Icon name="alert-triangle" className="mt-0.5 w-4 h-4 shrink-0" />
          <span className="break-words">{err}</span>
        </div>
      )}

      {exporting && !data && (
        <div className="flex items-center gap-2 text-xs text-ink-muted">
          <Spinner className="w-3.5 h-3.5 text-accent" />
          Generating the FHIR R4 bundle and running local validation...
        </div>
      )}

      {data && (
        <div className="space-y-4">
          {/* Structural bundle summary */}
          <div className="rounded-lg border border-line bg-surface-muted/30 p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">FHIR R4 bundle</h3>
              <Badge tone={data.validation.valid ? "success" : "danger"}>
                {data.validation.valid ? "Valid" : "Invalid"}
              </Badge>
            </div>

            <div className="mt-3 space-y-2">
              <DataRow label="Bundle ID">
                <span className="break-all font-mono text-[11px]">{data.bundle.id}</span>
              </DataRow>
              <DataRow label="Entries">
                <span className="num">{data.validation.entries}</span>
              </DataRow>
              <DataRow label="Profile">
                <span className="font-mono text-[11px]">{data.validation.profile}</span>
              </DataRow>
            </div>

            {data.validation.issues && data.validation.issues.length > 0 && (
              <ul className="mt-3 space-y-1 border-t border-line pt-3 text-[11px] text-danger">
                {data.validation.issues.map((issue, i) => (
                  <li key={i}>{issue}</li>
                ))}
              </ul>
            )}

            <div className="mt-4 border-t border-line pt-3">
              <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-ink-subtle">
                Resources ({data.bundle.entry.length})
              </div>
              <ul className="grid gap-1 sm:grid-cols-2">
                {data.bundle.entry.map((e, i) => (
                  <li key={i} className="font-mono text-[11px] text-ink-muted">
                    {e.resource.resourceType}/
                    <span className="text-ink-subtle">{e.resource.id.slice(0, 8)}…</span>
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {/* HAPI validator */}
          <div className="rounded-lg border border-line p-4">
            <div className="flex items-center justify-between gap-3">
              <h3 className="text-sm font-semibold text-ink">HAPI FHIR validator</h3>
              {data.hapi_validation && (
                <Badge tone={data.hapi_validation.valid ? "success" : "warning"}>
                  {data.hapi_validation.valid ? "Pass" : "Issues"}
                </Badge>
              )}
            </div>

            {!data.hapi_validation && (
              <p className="mt-2 text-xs text-ink-muted">
                Not available (Java or validator_cli.jar missing on server).
              </p>
            )}

            {data.hapi_validation && !data.hapi_validation.available && (
              <p className="mt-2 text-xs text-warning">
                {data.hapi_validation.stderr || "Validator unavailable"}
              </p>
            )}

            {data.hapi_validation && data.hapi_validation.available && (
              <>
                <div className="mt-3 grid grid-cols-3 gap-3">
                  <div>
                    <div className="text-[11px] text-ink-muted">Errors</div>
                    <div
                      className={
                        "mt-0.5 text-lg font-semibold num " +
                        (data.hapi_validation.error_count === 0
                          ? "text-success"
                          : "text-danger")
                      }
                    >
                      {data.hapi_validation.error_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-muted">Warnings</div>
                    <div className="mt-0.5 text-lg font-semibold text-ink num">
                      {data.hapi_validation.warning_count}
                    </div>
                  </div>
                  <div>
                    <div className="text-[11px] text-ink-muted">Info</div>
                    <div className="mt-0.5 text-lg font-semibold text-ink-muted num">
                      {data.hapi_validation.info_count}
                    </div>
                  </div>
                </div>

                {data.hapi_validation.issues.length > 0 && (
                  <ul className="mt-3 max-h-48 space-y-1.5 overflow-auto border-t border-line pt-3 text-[11px]">
                    {data.hapi_validation.issues.map((i, k) => (
                      <li
                        key={k}
                        className={
                          i.severity === "error"
                            ? "text-danger"
                            : i.severity === "warning"
                            ? "text-warning"
                            : "text-ink-muted"
                        }
                      >
                        <span className="font-mono">[{i.severity}]</span> {i.diagnostics}
                        {i.location.length > 0 && (
                          <div className="ml-3 font-mono text-ink-subtle">
                            {i.location.join(", ")}
                          </div>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </>
            )}
          </div>
        </div>
      )}
    </section>
  );
}
