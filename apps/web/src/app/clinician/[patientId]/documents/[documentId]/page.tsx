"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import ClinicalShell from "@/components/clinical/ClinicalShell";
import Icon from "@/components/ui/Icon";
import {
  Badge,
  Card,
  EmptyState,
  ErrorBanner,
  LoadingState,
  cx,
} from "@/components/ui";

type Region = {
  text: string;
  confidence: number;
  bbox: number[][];
  page?: number;
};

type PageData = {
  page: number;
  text: string;
  mean_confidence: number | null;
  regions: Region[];
};

type DocumentDetail = {
  id: string;
  patient_id: string;
  filename: string;
  document_type: string;
  language: string;
  size_bytes: number;
  uploaded_at: string;
  verified_text: string;
  verified_confidence: number | null;
  needs_review: boolean;
  file_url: string | null;
  pages: PageData[];
};

export default function DocumentDetailPage() {
  const params = useParams<{ patientId: string; documentId: string }>();
  const patientId = params.patientId;
  const documentId = params.documentId;

  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [activeTab, setActiveTab] = useState<"image" | "text">("image");
  const imgRef = useRef<HTMLImageElement | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [displayedWidth, setDisplayedWidth] = useState<number>(0);

  async function load() {
    setErr(null);
    setLoading(true);
    try {
      const r = await fetch("/api/v1/documents/" + documentId);
      if (!r.ok) throw new Error(await r.text());
      setDoc(await r.json());
    } catch (e: any) {
      setErr(e?.message ?? String(e));
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    load();
  }, [documentId]);

  function onImgLoad() {
    if (!imgRef.current) return;
    setImgSize({
      w: imgRef.current.naturalWidth,
      h: imgRef.current.naturalHeight,
    });
    setDisplayedWidth(imgRef.current.clientWidth);
  }

  useEffect(() => {
    if (!imgRef.current) return;
    const ro = new ResizeObserver(() => {
      if (imgRef.current) setDisplayedWidth(imgRef.current.clientWidth);
    });
    ro.observe(imgRef.current);
    return () => ro.disconnect();
  }, [doc]);

  const regions = doc?.pages[0]?.regions ?? [];
  const scale = imgSize && displayedWidth ? displayedWidth / imgSize.w : 1;

  return (
    <ClinicalShell active="patients">
      <div className="mx-auto max-w-[1400px] space-y-6 px-4 py-6 sm:px-6 lg:px-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Link
            href={`/clinician/${patientId}/documents`}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-ink-muted hover:text-ink"
          >
            <Icon name="arrow-left" className="w-3.5 h-3.5" />
            All documents
          </Link>
          <Link
            href={`/clinician/${patientId}/timeline`}
            className="text-xs font-medium text-accent hover:underline"
          >
            Open timeline
          </Link>
        </div>

        {err && <ErrorBanner message={err} onRetry={load} />}
        {loading && <LoadingState label="Loading document..." />}

        {doc && (
          <>
            <div className="flex flex-wrap items-start justify-between gap-4 border-b border-line pb-5">
              <div className="min-w-0">
                <h1 className="truncate text-xl font-semibold tracking-tight text-ink">
                  {doc.filename}
                </h1>
                <div className="mt-2 flex flex-wrap items-center gap-2 text-xs text-ink-muted">
                  <Badge mono>{doc.document_type}</Badge>
                  <Badge mono>{doc.language?.toUpperCase()}</Badge>
                  <span>{(doc.size_bytes / 1024).toFixed(1)} KB</span>
                  <span className="text-line-strong">·</span>
                  <span>{new Date(doc.uploaded_at).toLocaleString()}</span>
                </div>
                <div className="mt-1 font-mono text-[11px] text-ink-subtle">
                  {doc.id}
                </div>
              </div>
              <div className="flex items-center gap-2">
                {doc.verified_confidence != null && (
                  <Badge tone="accent">
                    Confidence {doc.verified_confidence.toFixed(2)}
                  </Badge>
                )}
                {doc.needs_review ? (
                  <Badge tone="warning">Needs review</Badge>
                ) : (
                  <Badge tone="success">Verified</Badge>
                )}
              </div>
            </div>

            <div className="flex gap-1 border-b border-line">
              {(
                [
                  { key: "image", label: "Image & OCR regions" },
                  { key: "text", label: "Extracted text" },
                ] as const
              ).map((t) => (
                <button
                  key={t.key}
                  onClick={() => setActiveTab(t.key)}
                  className={cx(
                    "relative px-3 py-2 text-[13px] font-medium transition-colors",
                    activeTab === t.key
                      ? "text-accent"
                      : "text-ink-muted hover:text-ink"
                  )}
                >
                  {t.label}
                  {activeTab === t.key && (
                    <span className="absolute inset-x-2 bottom-0 h-0.5 rounded-full bg-accent" />
                  )}
                </button>
              ))}
            </div>

            {activeTab === "image" && (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                <div className="lg:col-span-2">
                  {doc.file_url ? (
                    <div className="relative overflow-hidden rounded-card border border-line bg-surface-muted">
                      <img
                        ref={imgRef}
                        src={doc.file_url}
                        alt={doc.filename}
                        onLoad={onImgLoad}
                        className="block h-auto w-full"
                      />
                      {imgSize &&
                        regions.map((r, idx) => {
                          if (!r.bbox || r.bbox.length < 3) return null;
                          const xs = r.bbox.map((p) => p[0]);
                          const ys = r.bbox.map((p) => p[1]);
                          const x = Math.min(...xs) * scale;
                          const y = Math.min(...ys) * scale;
                          const w = (Math.max(...xs) - Math.min(...xs)) * scale;
                          const h = (Math.max(...ys) - Math.min(...ys)) * scale;
                          const isHover = hoveredIdx === idx;
                          const isLowConf = r.confidence < 0.7;
                          return (
                            <div
                              key={idx}
                              onMouseEnter={() => setHoveredIdx(idx)}
                              onMouseLeave={() => setHoveredIdx(null)}
                              className={cx(
                                "absolute cursor-pointer border-2 transition-colors",
                                isHover
                                  ? "border-accent bg-accent/20"
                                  : isLowConf
                                  ? "border-warning bg-warning/10"
                                  : "border-accent/40 hover:border-accent"
                              )}
                              style={{ left: x, top: y, width: w, height: h }}
                              title={r.text}
                            />
                          );
                        })}
                    </div>
                  ) : (
                    <EmptyState
                      className="bg-surface"
                      icon="file-text"
                      title="No image available"
                      description="This document was uploaded as a PDF or an older upload without a preview image."
                    />
                  )}
                  <p className="mt-2 text-xs text-ink-muted">
                    {regions.length} OCR regions. Hover a region to highlight it.{" "}
                    <span className="text-warning">Amber</span> indicates low confidence (&lt; 0.70).
                  </p>
                </div>

                <Card className="flex max-h-[70vh] flex-col overflow-hidden">
                  <div className="border-b border-line bg-surface-muted/60 px-4 py-2.5 text-xs font-semibold text-ink-muted">
                    Regions ({regions.length})
                  </div>
                  <ul className="divide-y divide-line overflow-auto text-xs">
                    {regions.map((r, idx) => (
                      <li
                        key={idx}
                        onMouseEnter={() => setHoveredIdx(idx)}
                        onMouseLeave={() => setHoveredIdx(null)}
                        className={cx(
                          "cursor-pointer px-4 py-2.5 transition-colors",
                          hoveredIdx === idx && "bg-accent-soft"
                        )}
                      >
                        <div className="flex items-center justify-between">
                          <span
                            className={cx(
                              "font-mono",
                              r.confidence < 0.7 ? "text-warning" : "text-ink-subtle"
                            )}
                          >
                            [{r.confidence.toFixed(2)}]
                          </span>
                          <span className="text-ink-subtle">#{idx}</span>
                        </div>
                        <div className="mt-0.5 text-ink">{r.text}</div>
                      </li>
                    ))}
                  </ul>
                </Card>
              </div>
            )}

            {activeTab === "text" && (
              <div className="space-y-4">
                {doc.pages.map((p) => (
                  <Card key={p.page} className="p-5">
                    <div className="mb-2 flex items-center justify-between text-xs text-ink-muted">
                      <span className="font-semibold text-ink">Page {p.page}</span>
                      {p.mean_confidence != null && (
                        <span className="font-mono">
                          mean confidence {p.mean_confidence.toFixed(2)}
                        </span>
                      )}
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-6 text-ink">
                      {p.text}
                    </pre>
                  </Card>
                ))}
                {doc.verified_text && (
                  <Card className="border-accent-border bg-accent-soft/50 p-5">
                    <div className="mb-2 text-xs font-semibold text-accent">
                      AI-corrected (verified) text
                    </div>
                    <pre className="whitespace-pre-wrap font-mono text-xs leading-6 text-ink">
                      {doc.verified_text}
                    </pre>
                  </Card>
                )}
              </div>
            )}
          </>
        )}
      </div>
    </ClinicalShell>
  );
}
