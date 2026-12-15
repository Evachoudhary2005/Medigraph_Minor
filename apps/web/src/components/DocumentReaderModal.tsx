"use client";
import { useEffect, useRef, useState } from "react";
import {
  isEnglishLang,
  isHindiLang,
  speakWithBrowserFallback,
  stopBrowserSpeech,
} from "@/lib/languages";
import Icon from "@/components/ui/Icon";
import { Badge, Button, LoadingState, cx } from "@/components/ui";

type Region = {
  text: string;
  confidence: number;
  bbox: number[][];
};

type PageData = {
  page: number;
  text: string;
  mean_confidence: number | null;
  regions: Region[];
};

type VerifiedFields = {
  patient_name?: string | null;
  age?: string | null;
  gender?: string | null;
  issue_date?: string | null;
  complaints?: string[];
  medications?: Array<{
    generic?: string | null;
    brand?: string | null;
    dose?: string | null;
    frequency?: string | null;
    duration?: string | null;
    confidence?: number;
  }>;
  diagnoses?: string[];
  investigations?: Array<{
    name: string;
    value: string;
    unit?: string | null;
    reference_range?: string | null;
  }>;
  allergies?: string[];
  follow_up?: string | null;
};

export type DocumentDetail = {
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
  verified?: {
    verified_text?: string;
    fields?: VerifiedFields;
    overall_confidence?: number;
    needs_human_review?: boolean;
    review_reasons?: string[];
  } | null;
  file_url: string | null;
  pages: PageData[];
};

type Props = {
  documentId: string | null;
  lang: string;
  onClose: () => void;
};

export default function DocumentReaderModal({ documentId, lang, onClose }: Props) {
  const [doc, setDoc] = useState<DocumentDetail | null>(null);
  const [loading, setLoading] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const [activeTab, setActiveTab] = useState<"read" | "scan">("read");
  const [hoveredIdx, setHoveredIdx] = useState<number | null>(null);
  const [speaking, setSpeaking] = useState(false);

  const imgRef = useRef<HTMLImageElement | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const [imgSize, setImgSize] = useState<{ w: number; h: number } | null>(null);
  const [displayedWidth, setDisplayedWidth] = useState<number>(0);

  useEffect(() => {
    if (!documentId) {
      setDoc(null);
      return;
    }
    let cancelled = false;
    (async () => {
      setLoading(true);
      setErr(null);
      setActiveTab("read");
      setImgSize(null);
      try {
        const r = await fetch("/api/v1/documents/" + documentId);
        if (!r.ok) throw new Error(await r.text());
        const data = await r.json();
        if (!cancelled) setDoc(data);
      } catch (e: any) {
        if (!cancelled) setErr(e?.message ?? String(e));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      stopBrowserSpeech();
    };
  }, [documentId]);

  useEffect(() => {
    if (!documentId) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [documentId, onClose]);

  useEffect(() => {
    if (!imgRef.current) return;
    const ro = new ResizeObserver(() => {
      if (imgRef.current) setDisplayedWidth(imgRef.current.clientWidth);
    });
    ro.observe(imgRef.current);
    return () => ro.disconnect();
  }, [doc, activeTab]);

  if (!documentId) return null;

  const isHi = isHindiLang(lang);
  const regions = doc?.pages?.[0]?.regions ?? [];
  const scale = imgSize && displayedWidth ? displayedWidth / imgSize.w : 1;
  const isPdf = (doc?.filename || "").toLowerCase().endsWith(".pdf");
  const rawText = (doc?.verified_text || doc?.pages?.[0]?.text || "").trim();
  const fields = doc?.verified?.fields;

  async function readAloud() {
    if (!rawText) return;
    if (speaking) {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      stopBrowserSpeech();
      setSpeaking(false);
      return;
    }
    setSpeaking(true);
    try {
      const r = await fetch("/api/v1/speech/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: rawText.slice(0, 1500),
          language: lang === "auto" ? "en-IN" : lang,
          translate_from: isEnglishLang(lang) ? undefined : "en",
        }),
      });
      if (!r.ok) {
        const started = speakWithBrowserFallback(rawText.slice(0, 1500), lang, () =>
          setSpeaking(false)
        );
        if (!started) setSpeaking(false);
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        setSpeaking(false);
        URL.revokeObjectURL(url);
      };
      await audio.play();
    } catch {
      const started = speakWithBrowserFallback(rawText.slice(0, 1500), lang, () =>
        setSpeaking(false)
      );
      if (!started) setSpeaking(false);
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-ink/45 p-4 backdrop-blur-[2px]"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
    >
      <div
        className="flex max-h-[88vh] w-full max-w-4xl flex-col overflow-hidden rounded-card border border-line bg-surface shadow-dialog"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="flex items-start justify-between gap-4 border-b border-line px-5 py-4">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="truncate text-base font-semibold text-ink">
                {doc?.filename ||
                  (isHi ? "दस्तावेज़ लोड हो रहा है..." : "Loading document...")}
              </h2>
              {doc?.document_type && <Badge mono>{doc.document_type}</Badge>}
              {doc?.needs_review && (
                <Badge tone="warning">
                  {isHi ? "डॉक्टर समीक्षा आवश्यक" : "Needs clinician review"}
                </Badge>
              )}
            </div>
            {doc && (
              <p className="mt-1 text-xs text-ink-muted">
                {new Date(doc.uploaded_at).toLocaleString()} ·{" "}
                {(doc.size_bytes / 1024).toFixed(1)} KB
                {doc.verified_confidence != null &&
                  ` · AI ${Math.round(doc.verified_confidence * 100)}%`}
              </p>
            )}
          </div>

          <div className="flex shrink-0 items-center gap-2">
            {rawText && (
              <Button
                size="sm"
                variant={speaking ? "primary" : "secondary"}
                icon={speaking ? "x" : "activity"}
                onClick={readAloud}
              >
                {speaking
                  ? isHi
                    ? "रोकें"
                    : "Stop"
                  : isHi
                  ? "सुनें"
                  : "Read aloud"}
              </Button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded-md p-1 text-ink-subtle transition-colors hover:bg-surface-muted hover:text-ink"
              aria-label="Close"
            >
              <Icon name="x" className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Tabs */}
        {doc && (
          <div className="flex items-center gap-1 border-b border-line px-5">
            {(
              [
                {
                  key: "read",
                  label: isHi ? "सत्यापित विवरण व पाठ" : "Extracted & verified text",
                },
                {
                  key: "scan",
                  label: isHi ? "मूल स्कैन व OCR बॉक्स" : "Original scan + OCR boxes",
                },
              ] as const
            ).map((t) => (
              <button
                key={t.key}
                type="button"
                onClick={() => setActiveTab(t.key)}
                className={cx(
                  "relative px-3 py-2.5 text-[13px] font-medium transition-colors",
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
        )}

        {/* Body */}
        <div className="flex-1 space-y-4 overflow-y-auto p-5">
          {loading && <LoadingState label={isHi ? "रिपोर्ट खोली जा रही है..." : "Opening document..."} />}

          {err && (
            <div className="rounded-lg border border-danger-border bg-danger-soft px-4 py-3 text-xs text-danger">
              {err}
            </div>
          )}

          {doc && activeTab === "read" && (
            <div className="space-y-4">
              {fields && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  {fields.medications && fields.medications.length > 0 && (
                    <div className="rounded-lg border border-success-border bg-success-soft/50 p-4">
                      <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-success">
                        {isHi ? "दवाइयां (Medications)" : "Extracted medications"}
                      </div>
                      <ul className="space-y-1.5 text-xs text-ink">
                        {fields.medications.map((m, i) => (
                          <li key={i} className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {m.brand || m.generic || "Unknown"}
                              {m.generic && m.brand && m.generic !== m.brand
                                ? ` (${m.generic})`
                                : ""}
                            </span>
                            <span className="font-mono text-[11px] text-ink-muted">
                              {[m.dose, m.frequency, m.duration].filter(Boolean).join(" · ")}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {((fields.complaints && fields.complaints.length > 0) ||
                    (fields.diagnoses && fields.diagnoses.length > 0) ||
                    (fields.allergies && fields.allergies.length > 0)) && (
                    <div className="space-y-2 rounded-lg border border-line bg-surface-muted/30 p-4 text-xs">
                      {fields.complaints && fields.complaints.length > 0 && (
                        <div>
                          <span className="font-semibold text-ink">
                            {isHi ? "लक्षण: " : "Complaints: "}
                          </span>
                          <span className="text-ink-muted">{fields.complaints.join(", ")}</span>
                        </div>
                      )}
                      {fields.diagnoses && fields.diagnoses.length > 0 && (
                        <div>
                          <span className="font-semibold text-ink">
                            {isHi ? "निदान: " : "Diagnoses: "}
                          </span>
                          <span className="text-ink-muted">{fields.diagnoses.join(", ")}</span>
                        </div>
                      )}
                      {fields.allergies && fields.allergies.length > 0 && (
                        <div>
                          <span className="font-semibold text-ink">
                            {isHi ? "एलर्जी: " : "Allergies: "}
                          </span>
                          <span className="text-ink-muted">{fields.allergies.join(", ")}</span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {fields?.investigations && fields.investigations.length > 0 && (
                <div className="rounded-lg border border-accent-border bg-accent-soft/40 p-4">
                  <div className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-accent">
                    {isHi ? "जांच परिणाम" : "Lab investigations"}
                  </div>
                  <div className="grid grid-cols-1 gap-2 text-xs sm:grid-cols-2">
                    {fields.investigations.map((inv, idx) => (
                      <div
                        key={idx}
                        className="flex justify-between gap-2 rounded-lg border border-line bg-surface px-3 py-2"
                      >
                        <span className="font-medium text-ink">{inv.name}</span>
                        <span className="font-mono text-ink-muted">
                          {inv.value} {inv.unit || ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {doc.verified_text ? (
                <div className="rounded-lg border border-accent-border bg-accent-soft/40 p-4">
                  <div className="mb-2 text-xs font-semibold text-accent">
                    {isHi
                      ? "AI-सत्यापित पाठ"
                      : "AI-verified document text"}
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink">
                    {doc.verified_text}
                  </pre>
                </div>
              ) : null}

              {doc.pages?.map((p) => (
                <div
                  key={p.page}
                  className="rounded-lg border border-line bg-surface-muted/30 p-4"
                >
                  <div className="mb-2 text-[11px] font-medium text-ink-muted">
                    {isHi
                      ? `पृष्ठ ${p.page} (OCR पाठ)`
                      : `Page ${p.page} · OCR raw text`}
                    {p.mean_confidence != null &&
                      ` · conf ${p.mean_confidence.toFixed(2)}`}
                  </div>
                  <pre className="whitespace-pre-wrap font-mono text-xs leading-relaxed text-ink-muted">
                    {p.text || (isHi ? "कोई पाठ उपलब्ध नहीं" : "No OCR text recorded.")}
                  </pre>
                </div>
              ))}
            </div>
          )}

          {doc && activeTab === "scan" && (
            <div className="space-y-4">
              {doc.file_url ? (
                isPdf ? (
                  <div className="space-y-2">
                    <iframe
                      src={doc.file_url}
                      title={doc.filename}
                      className="h-[55vh] w-full rounded-lg border border-line"
                    />
                    <a
                      href={doc.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1 text-xs font-medium text-accent hover:underline"
                    >
                      {isHi ? "नई टैब में PDF खोलें" : "Open PDF in new tab"}
                      <Icon name="chevron-right" className="w-3 h-3" />
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 gap-4 lg:grid-cols-3">
                    <div className="lg:col-span-2">
                      <div className="relative overflow-hidden rounded-lg border border-line bg-surface-muted">
                        <img
                          ref={imgRef}
                          src={doc.file_url}
                          alt={doc.filename}
                          onLoad={() => {
                            if (!imgRef.current) return;
                            setImgSize({
                              w: imgRef.current.naturalWidth,
                              h: imgRef.current.naturalHeight,
                            });
                            setDisplayedWidth(imgRef.current.clientWidth);
                          }}
                          className="block h-auto w-full"
                        />
                        {imgSize &&
                          regions.map((r, idx) => {
                            if (!r.bbox || r.bbox.length < 3) return null;
                            const xs = r.bbox.map((pt) => pt[0]);
                            const ys = r.bbox.map((pt) => pt[1]);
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
                    </div>
                    <div className="max-h-[55vh] overflow-auto rounded-lg border border-line bg-surface">
                      <div className="sticky top-0 border-b border-line bg-surface-muted/60 px-3 py-2 text-[11px] font-semibold text-ink-muted">
                        OCR regions ({regions.length})
                      </div>
                      <ul className="divide-y divide-line text-xs">
                        {regions.map((r, idx) => (
                          <li
                            key={idx}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className={cx(
                              "cursor-pointer p-2.5",
                              hoveredIdx === idx ? "bg-accent-soft" : "hover:bg-surface-muted/50"
                            )}
                          >
                            <div className="flex justify-between font-mono text-[10px] text-ink-subtle">
                              <span
                                className={
                                  r.confidence < 0.7 ? "text-warning" : undefined
                                }
                              >
                                [{r.confidence.toFixed(2)}]
                              </span>
                              <span>#{idx}</span>
                            </div>
                            <div className="mt-0.5 text-ink">{r.text}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )
              ) : (
                <p className="text-sm text-ink-muted">
                  {isHi
                    ? "मूल फ़ाइल उपलब्ध नहीं है।"
                    : "Original file preview not available."}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
