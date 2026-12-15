"use client";
import { useEffect, useRef, useState } from "react";
import {
  isEnglishLang,
  isHindiLang,
  speakWithBrowserFallback,
  stopBrowserSpeech,
} from "@/lib/languages";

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
      className="fixed inset-0 z-50 bg-slate-950/60 backdrop-blur-sm flex items-center justify-center p-4"
      onClick={onClose}
    >
      <div
        className="w-full max-w-4xl max-h-[88vh] rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 shadow-2xl flex flex-col overflow-hidden"
        onClick={e => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-6 py-4 border-b border-slate-100 dark:border-slate-800 flex items-start justify-between gap-4">
          <div className="min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h2 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white truncate">
                {doc?.filename || (isHi ? "दस्तावेज़ लोड हो रहा है..." : "Loading document...")}
              </h2>
              {doc?.document_type && (
                <span className="text-[10px] uppercase font-mono px-2 py-0.5 rounded-full bg-slate-100 dark:bg-slate-800 text-slate-600 dark:text-slate-300">
                  {doc.document_type}
                </span>
              )}
              {doc?.needs_review && (
                <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 dark:bg-amber-950/60 text-amber-800 dark:text-amber-300">
                  {isHi ? "डॉक्टर समीक्षा आवश्यक" : "Needs clinician review"}
                </span>
              )}
            </div>
            {doc && (
              <p className="text-xs text-slate-500 dark:text-slate-400 mt-0.5">
                {new Date(doc.uploaded_at).toLocaleString()} · {(doc.size_bytes / 1024).toFixed(1)} KB
                {doc.verified_confidence != null &&
                  ` · AI ${Math.round(doc.verified_confidence * 100)}%`}
              </p>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {rawText && (
              <button
                type="button"
                onClick={readAloud}
                className={
                  "px-3 py-1.5 rounded-xl text-xs font-semibold border transition-colors " +
                  (speaking
                    ? "border-indigo-500 bg-indigo-600 text-white"
                    : "border-slate-200 dark:border-slate-700 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800")
                }
              >
                {speaking
                  ? (isHi ? "⏹ रोकें" : "⏹ Stop")
                  : (isHi ? "🔊 सुनें" : "🔊 Read Aloud")}
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="w-8 h-8 rounded-xl border border-slate-200 dark:border-slate-700 text-slate-500 hover:text-slate-900 dark:hover:text-white flex items-center justify-center text-sm"
              aria-label="Close"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Tabs */}
        {doc && (
          <div className="px-6 pt-3 flex items-center gap-2 border-b border-slate-100 dark:border-slate-800">
            <button
              type="button"
              onClick={() => setActiveTab("read")}
              className={
                "px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors " +
                (activeTab === "read"
                  ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")
              }
            >
              {isHi ? "सत्यापित विवरण व पाठ" : "Read Extracted & Verified Text"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("scan")}
              className={
                "px-3 py-2 text-xs sm:text-sm font-medium border-b-2 transition-colors " +
                (activeTab === "scan"
                  ? "border-indigo-600 text-indigo-600 dark:text-indigo-400"
                  : "border-transparent text-slate-500 hover:text-slate-800 dark:hover:text-slate-200")
              }
            >
              {isHi ? "मूल स्कैन व OCR बॉक्स" : "Original Scan + OCR Boxes"}
            </button>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-6 space-y-4">
          {loading && (
            <div className="py-12 flex items-center justify-center gap-2 text-sm text-slate-500">
              <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-indigo-500 animate-spin" />
              {isHi ? "रिपोर्ट खोली जा रही है..." : "Opening document..."}
            </div>
          )}

          {err && (
            <div className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-xs text-red-700">
              {err}
            </div>
          )}

          {doc && activeTab === "read" && (
            <div className="space-y-4">
              {fields && (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  {fields.medications && fields.medications.length > 0 && (
                    <div className="rounded-2xl border border-emerald-200 dark:border-emerald-900 bg-emerald-50/50 dark:bg-emerald-950/20 p-4">
                      <div className="text-xs font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300 mb-2">
                        {isHi ? "दवाइयां (Medications)" : "Extracted Medications"}
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-800 dark:text-slate-200">
                        {fields.medications.map((m, i) => (
                          <li key={i} className="flex items-center justify-between gap-2">
                            <span className="font-medium">
                              {m.brand || m.generic || "Unknown"}
                              {m.generic && m.brand && m.generic !== m.brand ? ` (${m.generic})` : ""}
                            </span>
                            <span className="font-mono text-[11px] text-slate-500">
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
                    <div className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4 space-y-2 text-xs">
                      {fields.complaints && fields.complaints.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {isHi ? "लक्षण: " : "Complaints: "}
                          </span>
                          <span className="text-slate-600 dark:text-slate-400">
                            {fields.complaints.join(", ")}
                          </span>
                        </div>
                      )}
                      {fields.diagnoses && fields.diagnoses.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {isHi ? "निदान: " : "Diagnoses: "}
                          </span>
                          <span className="text-slate-600 dark:text-slate-400">
                            {fields.diagnoses.join(", ")}
                          </span>
                        </div>
                      )}
                      {fields.allergies && fields.allergies.length > 0 && (
                        <div>
                          <span className="font-semibold text-slate-700 dark:text-slate-300">
                            {isHi ? "एलर्जी: " : "Allergies: "}
                          </span>
                          <span className="text-slate-600 dark:text-slate-400">
                            {fields.allergies.join(", ")}
                          </span>
                        </div>
                      )}
                    </div>
                  )}
                </div>
              )}

              {fields?.investigations && fields.investigations.length > 0 && (
                <div className="rounded-2xl border border-blue-200 dark:border-blue-900 bg-blue-50/40 dark:bg-blue-950/20 p-4">
                  <div className="text-xs font-bold uppercase tracking-wider text-blue-800 dark:text-blue-300 mb-2">
                    {isHi ? "जांच परिणाम (Investigations)" : "Lab Investigations"}
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 text-xs">
                    {fields.investigations.map((inv, idx) => (
                      <div key={idx} className="flex justify-between gap-2 bg-white dark:bg-slate-900 px-3 py-2 rounded-xl border border-blue-100 dark:border-blue-900/50">
                        <span className="font-medium text-slate-800 dark:text-slate-200">{inv.name}</span>
                        <span className="font-mono text-slate-600 dark:text-slate-400">
                          {inv.value} {inv.unit || ""}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {doc.verified_text ? (
                <div className="rounded-2xl border border-purple-200 dark:border-purple-900 bg-purple-50/50 dark:bg-purple-950/20 p-4">
                  <div className="text-xs font-semibold text-purple-900 dark:text-purple-300 mb-2">
                    {isHi ? "MedGemma सत्यापित पाठ" : "AI-Verified Document Text (MedGemma)"}
                  </div>
                  <pre className="text-xs whitespace-pre-wrap font-mono text-slate-800 dark:text-slate-200 leading-relaxed">
                    {doc.verified_text}
                  </pre>
                </div>
              ) : null}

              {doc.pages?.map(p => (
                <div key={p.page} className="rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/50 p-4">
                  <div className="text-xs text-slate-500 mb-2">
                    {isHi ? `पृष्ठ ${p.page} (PaddleOCR पाठ)` : `Page ${p.page} (PaddleOCR Raw Text)`}
                    {p.mean_confidence != null && ` · conf ${p.mean_confidence.toFixed(2)}`}
                  </div>
                  <pre className="text-xs whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300 leading-relaxed">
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
                      className="w-full h-[55vh] rounded-xl border border-slate-200 dark:border-slate-800"
                    />
                    <a
                      href={doc.file_url}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-block text-xs text-indigo-600 hover:underline"
                    >
                      {isHi ? "नई टैब में PDF खोलें ↗" : "Open PDF in new tab ↗"}
                    </a>
                  </div>
                ) : (
                  <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
                    <div className="lg:col-span-2">
                      <div className="relative rounded-xl border border-slate-200 dark:border-slate-800 overflow-hidden bg-slate-100">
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
                          className="w-full h-auto block"
                        />
                        {imgSize &&
                          regions.map((r, idx) => {
                            if (!r.bbox || r.bbox.length < 3) return null;
                            const xs = r.bbox.map(pt => pt[0]);
                            const ys = r.bbox.map(pt => pt[1]);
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
                                className={
                                  "absolute border-2 cursor-pointer " +
                                  (isHover
                                    ? "border-blue-600 bg-blue-300/30"
                                    : isLowConf
                                    ? "border-amber-500 bg-amber-200/20"
                                    : "border-blue-400/40 hover:border-blue-500")
                                }
                                style={{ left: x, top: y, width: w, height: h }}
                                title={r.text}
                              />
                            );
                          })}
                      </div>
                    </div>
                    <div className="lg:col-span-1 max-h-[55vh] overflow-auto rounded-xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-950">
                      <div className="sticky top-0 bg-slate-50 dark:bg-slate-900 px-3 py-2 text-xs font-medium text-slate-600 dark:text-slate-300 border-b border-slate-200 dark:border-slate-800">
                        OCR Regions ({regions.length})
                      </div>
                      <ul className="divide-y divide-slate-100 dark:divide-slate-800 text-xs">
                        {regions.map((r, idx) => (
                          <li
                            key={idx}
                            onMouseEnter={() => setHoveredIdx(idx)}
                            onMouseLeave={() => setHoveredIdx(null)}
                            className={
                              "p-2 cursor-pointer " +
                              (hoveredIdx === idx
                                ? "bg-blue-50 dark:bg-blue-950/40"
                                : "hover:bg-slate-50 dark:hover:bg-slate-900")
                            }
                          >
                            <div className="flex justify-between font-mono text-[10px] text-slate-400">
                              <span>[{r.confidence.toFixed(2)}]</span>
                              <span>#{idx}</span>
                            </div>
                            <div className="text-slate-700 dark:text-slate-200 mt-0.5">{r.text}</div>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>
                )
              ) : (
                <p className="text-sm text-slate-500">
                  {isHi ? "मूल फ़ाइल उपलब्ध नहीं है।" : "Original file preview not available."}
                </p>
              )}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
