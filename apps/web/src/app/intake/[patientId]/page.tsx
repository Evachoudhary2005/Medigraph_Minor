"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import MicButton from "@/components/MicButton";
import DocumentReaderModal, { DocumentDetail } from "@/components/DocumentReaderModal";
import {
  LANGUAGE_OPTIONS,
  getLanguageLabel,
  isEnglishLang,
  isHindiLang,
  normalizeLangCode,
  speakWithBrowserFallback,
  stopBrowserSpeech,
} from "@/lib/languages";

type Lang = string;

type ActiveOption = {
  value: any;
  label: string;
  label_en: string;
  label_hi: string;
};

type ActiveQuestion = {
  id: string;
  type: "text" | "duration" | "single_choice" | "multi_choice" | "yes_no" | string;
  text: string;
  text_en: string;
  text_hi: string;
  options: ActiveOption[];
};

type Session = {
  id: string;
  patient_id: string;
  questionnaire_id: string;
  language: string;
  status: string;
  answers: { question_id: string; value: any; source: string }[];
};

type DocItem = {
  id: string;
  filename: string;
  document_type: string;
  language: string;
  size_bytes: number;
  uploaded_at: string;
  needs_review?: boolean;
  verified_confidence?: number | null;
};

type ChatMessage = {
  role: "user" | "assistant";
  content: string;
  extracted?: string[];
  attachment?: { filename: string };
  docReview?: DocumentDetail;
};

const STARTER_PROMPTS: Record<"en" | "hi", string[]> = {
  en: [
    "I have had fever and headache for 3 days",
    "Cough and mild breathing trouble since yesterday",
    "Routine follow-up for diabetes and blood pressure",
  ],
  hi: [
    "मुझे 3 दिन से बुखार और सिरदर्द है",
    "कल से खांसी और सांस लेने में हल्की तकलीफ है",
    "शुगर और ब्लड प्रेशर की नियमित जांच के लिए आया हूँ",
  ],
};

export default function UnifiedChatIntakePage({ params }: { params: { patientId: string } }) {
  const patientId = params.patientId;

  const [selectedLang, setSelectedLang] = useState<Lang>("auto");
  const [detectedLang, setDetectedLang] = useState<string | null>(null);
  const [uiStrings, setUiStrings] = useState<Record<string, string>>({});
  const uiCacheRef = useRef<Record<string, Record<string, string>>>({});

  const activeLang = selectedLang === "auto" ? (detectedLang || "en-IN") : selectedLang;
  const lang = activeLang;
  const isHi = isHindiLang(activeLang);

  function L(key: string, enFallback: string, hiFallback?: string): string {
    if (isEnglishLang(activeLang)) return enFallback;
    if (isHi && hiFallback) return hiFallback;
    return uiStrings[key] || enFallback;
  }
  const [session, setSession] = useState<Session | null>(null);
  const [mode, setMode] = useState<"brief" | "returning">("brief");
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState<string | null>(null);

  // Unified chat + silent form state
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeQuestion, setActiveQuestion] = useState<ActiveQuestion | null>(null);
  const [multiSelected, setMultiSelected] = useState<string[]>([]);
  const [completedCount, setCompletedCount] = useState(0);
  const [totalCount, setTotalCount] = useState(0);
  const [readyToComplete, setReadyToComplete] = useState(false);

  const [chatInput, setChatInput] = useState("");
  const [chatBusy, setChatBusy] = useState(false);
  const [chatErr, setChatErr] = useState<string | null>(null);
  const [lastSaved, setLastSaved] = useState<string | null>(null);

  // Voice readback
  const [autoSpeak, setAutoSpeak] = useState(true);
  const [speakingIdx, setSpeakingIdx] = useState<number | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);

  // Prior reports & in-chat prescription upload
  const [docs, setDocs] = useState<DocItem[]>([]);
  const [showReportsDrawer, setShowReportsDrawer] = useState(false);
  const [readerDocId, setReaderDocId] = useState<string | null>(null);
  const [uploadingDoc, setUploadingDoc] = useState(false);
  const [processingDoc, setProcessingDoc] = useState(false);
  const docInputRef = useRef<HTMLInputElement | null>(null);
  const bottomRef = useRef<HTMLDivElement | null>(null);

  // Completion pipeline
  const [completed, setCompleted] = useState(false);
  const [finishing, setFinishing] = useState(false);
  const [pipelineStage, setPipelineStage] = useState<
    "idle" | "saving" | "timeline" | "ai" | "done" | "error"
  >("idle");
  const [aiReport, setAiReport] = useState<any | null>(null);
  const [pipelineError, setPipelineError] = useState<string | null>(null);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [messages, chatBusy, uploadingDoc]);

  useEffect(() => {
    const target = activeLang;
    if (!target || isEnglishLang(target) || isHindiLang(target)) {
      setUiStrings({});
      return;
    }
    if (uiCacheRef.current[target]) {
      setUiStrings(uiCacheRef.current[target]);
      return;
    }
    let cancelled = false;
    fetch("/api/v1/intake-ui-strings?lang=" + encodeURIComponent(target))
      .then(r => (r.ok ? r.json() : null))
      .then(data => {
        if (!cancelled && data?.strings) {
          uiCacheRef.current[target] = data.strings;
          setUiStrings(data.strings);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [activeLang]);

  useEffect(() => {
    (async () => {
      try {
        let chosen: Lang = "auto";
        try {
          const stored = window.localStorage.getItem("mg-intake-lang");
          if (stored) chosen = normalizeLangCode(stored);
        } catch {}
        try {
          const p = await fetch("/api/v1/patients/" + patientId).then(r => r.json());
          if (
            p?.preferred_language &&
            p.preferred_language !== "en" &&
            chosen === "auto"
          ) {
            chosen = normalizeLangCode(p.preferred_language);
          }
        } catch {}
        setSelectedLang(chosen);
        if (chosen !== "auto") {
          setDetectedLang(chosen);
        }

        const s: Session = await fetch("/api/v1/patients/" + patientId + "/intake-sessions", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ language: chosen === "auto" ? "en-IN" : chosen }),
        }).then(r => r.json());
        setSession(s);

        let priorDocs: DocItem[] = [];
        try {
          const dr = await fetch("/api/v1/documents?patient_id=" + patientId);
          if (dr.ok) {
            priorDocs = await dr.json();
            setDocs(priorDocs);
          }
        } catch {}

        const chosenMode: "brief" | "returning" =
          (s.answers?.length ?? 0) > 0 || priorDocs.length > 0 ? "returning" : "brief";
        setMode(chosenMode);

        // Initialize chat greeting + first active question
        const initRes = await fetch("/api/v1/intake-sessions/" + s.id + "/chat/init", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ mode: chosenMode, language: chosen }),
        }).then(r => r.json());

        setActiveQuestion(initRes.active_question ?? null);
        setCompletedCount(initRes.completed_count ?? 0);
        setTotalCount(initRes.total_count ?? 0);
        setReadyToComplete(Boolean(initRes.ready_to_complete));
        if (initRes.detected_language) {
          setDetectedLang(normalizeLangCode(initRes.detected_language));
        }
        if (initRes.reply) {
          setMessages([{ role: "assistant", content: initRes.reply }]);
        }
      } catch (e: any) {
        setErr(e?.message ?? String(e));
      } finally {
        setLoading(false);
      }
    })();
    // eslint-disable-next-line
  }, [patientId]);

  async function switchLang(nextRaw: Lang) {
    const next = normalizeLangCode(nextRaw);
    if (next === selectedLang) return;
    setSelectedLang(next);
    if (next === "auto") {
      setDetectedLang(null);
    } else {
      setDetectedLang(next);
    }
    try {
      window.localStorage.setItem("mg-intake-lang", next);
    } catch {}
    if (!session) return;
    try {
      const initRes = await fetch("/api/v1/intake-sessions/" + session.id + "/chat/init", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ mode, language: next }),
      }).then(r => r.json());
      setActiveQuestion(initRes.active_question ?? null);
      setCompletedCount(initRes.completed_count ?? 0);
      setTotalCount(initRes.total_count ?? 0);
      setReadyToComplete(Boolean(initRes.ready_to_complete));
      if (initRes.reply) {
        setMessages(prev => [...prev, { role: "assistant", content: initRes.reply }]);
      }
    } catch {}
  }

  async function speakText(text: string, idx: number, overrideLang?: string) {
    const targetLang = normalizeLangCode(overrideLang || activeLang);
    const speakLang = targetLang === "auto" ? "en-IN" : targetLang;
    try {
      if (audioRef.current) {
        audioRef.current.pause();
        audioRef.current = null;
      }
      stopBrowserSpeech();
      if (speakingIdx === idx) {
        setSpeakingIdx(null);
        return;
      }
      setSpeakingIdx(idx);
      const r = await fetch("/api/v1/speech/speak", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text, language: speakLang }),
      });
      if (!r.ok) {
        const started = speakWithBrowserFallback(text, speakLang, () => setSpeakingIdx(null));
        if (!started) setSpeakingIdx(null);
        return;
      }
      const blob = await r.blob();
      const url = URL.createObjectURL(blob);
      const audio = new Audio(url);
      audioRef.current = audio;
      audio.onended = () => {
        setSpeakingIdx(null);
        URL.revokeObjectURL(url);
      };
      audio.onerror = () => {
        setSpeakingIdx(null);
        URL.revokeObjectURL(url);
      };
      await audio.play();
    } catch {
      const started = speakWithBrowserFallback(text, speakLang, () => setSpeakingIdx(null));
      if (!started) setSpeakingIdx(null);
    }
  }

  async function sendIntakeChat(
    rawText: string,
    source: "chat" | "voice" = "chat",
    questionId?: string,
    selectedValue?: any,
    sttLanguage?: string
  ) {
    const text = rawText.trim();
    if (!text || !session || chatBusy) return;
    setChatErr(null);
    setMultiSelected([]);
    const historySnapshot = messages.map(m => ({ role: m.role, content: m.content }));
    setMessages(prev => [...prev, { role: "user", content: text }]);
    if (source === "chat" && !questionId) setChatInput("");
    setChatBusy(true);

    try {
      const r = await fetch("/api/v1/intake-sessions/" + session.id + "/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: text,
          history: historySnapshot,
          mode,
          language: selectedLang === "auto" ? "auto" : activeLang,
          stt_language: sttLanguage ?? null,
          source,
          question_id: questionId ?? null,
          selected_value: selectedValue ?? null,
        }),
      });
      if (!r.ok) throw new Error(await r.text());
      const res = await r.json();

      if (res.session) {
        setSession(res.session);
        setLastSaved(new Date().toLocaleTimeString());
      }
      setActiveQuestion(res.active_question ?? null);
      setCompletedCount(res.completed_count ?? 0);
      setTotalCount(res.total_count ?? 0);
      setReadyToComplete(Boolean(res.ready_to_complete));

      const replyLang = normalizeLangCode(res.detected_language || res.language || activeLang);
      if (replyLang && replyLang !== "auto") {
        setDetectedLang(replyLang);
        if (selectedLang !== "auto" && replyLang !== selectedLang && source === "voice") {
          setSelectedLang("auto");
        }
      }

      const extractedKeys = Object.keys(res.extracted_answers ?? {});
      const assistantMsg: ChatMessage = {
        role: "assistant",
        content: res.reply,
        extracted: extractedKeys,
      };
      setMessages(prev => {
        const next = [...prev, assistantMsg];
        if (autoSpeak && res.reply) {
          void speakText(res.reply, next.length - 1, replyLang);
        }
        return next;
      });
    } catch (e: any) {
      setChatErr(e?.message ?? String(e));
    } finally {
      setChatBusy(false);
    }
  }

  async function loadDocs() {
    try {
      const r = await fetch("/api/v1/documents?patient_id=" + patientId);
      if (r.ok) setDocs(await r.json());
    } catch {}
  }

  async function uploadAndReviewPrescription(file: File) {
    if (uploadingDoc || processingDoc) return;
    setChatErr(null);
    setUploadingDoc(true);
    setProcessingDoc(false);
    setMessages(prev => [
      ...prev,
      {
        role: "user",
        content: isHi ? `दस्तावेज़ अपलोड किया: ${file.name}` : `Uploaded document: ${file.name}`,
        attachment: { filename: file.name },
      },
    ]);

    try {
      const fd = new FormData();
      fd.append("patient_id", patientId);
      fd.append("language", lang);
      fd.append("file", file, file.name);
      const r = await fetch("/api/v1/documents/upload", { method: "POST", body: fd });
      if (!r.ok) {
        let msg = "Upload failed";
        try {
          const errData = await r.json();
          msg = errData.detail || msg;
        } catch {
          msg = (await r.text()) || msg;
        }
        throw new Error(msg);
      }
      const uploaded = await r.json();
      setProcessingDoc(true);

      // Run PaddleOCR + MedGemma verification & timeline build
      await fetch("/api/v1/documents/" + uploaded.document_id + "/process?actor=patient", {
        method: "POST",
      });
      await loadDocs();

      const detailRes = await fetch("/api/v1/documents/" + uploaded.document_id);
      const detail: DocumentDetail | null = detailRes.ok ? await detailRes.json() : null;

      const medCount = detail?.verified?.fields?.medications?.length ?? 0;
      const reviewSummary = detail
        ? isHi
          ? `मैंने "${file.name}" को PaddleOCR और MedGemma से जाँच लिया है (${medCount} दवाइयाँ मिलीं)। आप नीचे पूरा विवरण पढ़ सकते हैं या 'प्रवेश पूर्ण करें' चुन सकते हैं।`
          : `I reviewed "${file.name}" with PaddleOCR & MedGemma (${medCount} medication${medCount === 1 ? "" : "s"} identified). You can read the full report below or complete your intake.`
        : isHi
        ? `"${file.name}" प्राप्त हो गया है और डॉक्टर की समीक्षा के लिए जोड़ दिया गया है।`
        : `"${file.name}" was received and added for your physician's review.`;

      setMessages(prev => {
        const next: ChatMessage[] = [
          ...prev,
          {
            role: "assistant",
            content: reviewSummary,
            docReview: detail ?? undefined,
          },
        ];
        if (autoSpeak) void speakText(reviewSummary, next.length - 1);
        return next;
      });
    } catch (e: any) {
      setChatErr(e?.message ?? String(e));
    } finally {
      setUploadingDoc(false);
      setProcessingDoc(false);
    }
  }

  async function complete() {
    if (!session || finishing) return;
    setFinishing(true);
    setPipelineError(null);
    setCompleted(true);
    setPipelineStage("saving");

    try {
      await fetch("/api/v1/intake-sessions/" + session.id + "/complete", { method: "POST" });
      setPipelineStage("timeline");

      await fetch("/api/v1/timeline/build/" + patientId, { method: "POST" });
      setPipelineStage("ai");

      const report = await fetch(
        "/api/v1/summary/" + patientId + "/generate?actor=system",
        { method: "POST" }
      ).then(r => {
        if (!r.ok) throw new Error("AI generation failed: " + r.status);
        return r.json();
      });

      setAiReport(report);
      setPipelineStage("done");
    } catch (e: any) {
      setPipelineError(e?.message ?? String(e));
      setPipelineStage("error");
    } finally {
      setFinishing(false);
    }
  }

  const progress = totalCount ? Math.round((completedCount / totalCount) * 100) : 0;

  if (loading) {
    return (
      <main className="min-h-screen bg-slate-50 dark:bg-slate-950 flex items-center justify-center">
        <div className="flex items-center gap-3 text-slate-500 dark:text-slate-400 text-sm">
          <span className="w-4 h-4 rounded-full border-2 border-slate-300 border-t-indigo-500 animate-spin" />
          {isHi ? "चैट प्रवेश लोड हो रहा है..." : "Starting Sarvam medical intake..."}
        </div>
      </main>
    );
  }

  if (completed) {
    return (
      <main className="relative min-h-screen bg-slate-50 dark:bg-[#070b18] flex items-center justify-center p-6">
        <div className="max-w-xl w-full">
          <div className="rounded-3xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-8 shadow-xl">
            <div className="text-center">
              <div className="text-[10px] uppercase tracking-widest font-semibold text-slate-400">
                {pipelineStage === "done" || pipelineStage === "error" ? "Complete" : "Processing"}
              </div>
              <h1 className="mt-2 text-2xl font-bold text-slate-900 dark:text-white">
                {pipelineStage === "done"
                  ? L("report_ready", "Your report is ready", "आपकी रिपोर्ट तैयार है")
                  : pipelineStage === "error"
                  ? (isHi ? "कुछ गलत हो गया" : "Something went wrong")
                  : L("preparing_report", "Preparing your report", "रिपोर्ट तैयार हो रही है")}
              </h1>
              <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
                {isHi ? "इसमें एक मिनट तक लग सकता है।" : "This may take up to a minute."}
              </p>
            </div>

            <ol className="mt-8 space-y-4">
              <StageRow
                label={isHi ? "आपके उत्तर सहेजे जा रहे हैं" : "Saving your intake responses"}
                state={stageState(pipelineStage, "saving")}
              />
              <StageRow
                label={isHi ? "स्वास्थ्य टाइमलाइन बनाया जा रहा है" : "Building your health timeline"}
                state={stageState(pipelineStage, "timeline")}
              />
              <StageRow
                label={isHi ? "क्लिनिकल सारांश तैयार हो रहा है" : "Generating clinical summary (MedGemma)"}
                state={stageState(pipelineStage, "ai")}
              />
            </ol>

            {pipelineError && (
              <div className="mt-6 rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-3 text-xs text-red-800 dark:text-red-300">
                {pipelineError}
              </div>
            )}

            {pipelineStage === "done" && (
              <div className="mt-6 rounded-xl border border-emerald-200 dark:border-emerald-900 bg-gradient-to-br from-emerald-50 to-teal-50 dark:from-emerald-950/40 dark:to-teal-950/30 p-4">
                <div className="flex items-start gap-3">
                  <div className="w-8 h-8 rounded-lg bg-emerald-500 text-white flex items-center justify-center shrink-0">
                    ✓
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-emerald-900 dark:text-emerald-200">
                      {L("sent_to_physician", "Sent to your physician", "चिकित्सक को भेजा गया")}
                    </div>
                    <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                      {isHi
                        ? "डॉक्टर परामर्श से पहले इसकी समीक्षा करेंगे।"
                        : "Your doctor will review it before your visit."}
                    </p>
                  </div>
                </div>
              </div>
            )}

            <div className="mt-6 flex flex-col gap-2">
              {pipelineStage === "done" && (
                <>
                  <Link
                    href={`/patient/${patientId}`}
                    className="w-full text-center px-4 py-2.5 rounded-xl text-sm font-semibold bg-blue-600 hover:bg-blue-700 text-white transition-colors"
                  >
                    {L("open_dashboard", "Open My Patient Dashboard →", "मेरा रोगी डैशबोर्ड खोलें →")}
                  </Link>
                  <button
                    onClick={() => setCompleted(false)}
                    className="px-4 py-2 rounded-lg text-xs font-medium text-slate-600 dark:text-slate-400 hover:text-slate-900 dark:hover:text-white"
                  >
                    {L("back_to_chat", "Back to intake chat", "प्रवेश चैट पर लौटें")}
                  </button>
                </>
              )}
              {pipelineStage === "error" && (
                <button
                  onClick={() => complete()}
                  className="px-4 py-2.5 rounded-lg text-sm font-medium bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                >
                  {isHi ? "पुनः प्रयास" : "Try again"}
                </button>
              )}
            </div>
          </div>

          {pipelineStage === "done" && aiReport?.narrative && (
            <details open className="mt-4 rounded-2xl border border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 overflow-hidden">
              <summary className="cursor-pointer px-5 py-4 text-sm font-medium text-slate-700 dark:text-slate-200 select-none">
                {isHi ? "आपका AI क्लिनिकल सारांश" : "Your AI-generated clinical summary"}
              </summary>
              <div className="border-t border-slate-100 dark:border-slate-800 px-5 py-4">
                <pre className="text-xs whitespace-pre-wrap font-mono text-slate-700 dark:text-slate-300 max-h-96 overflow-auto leading-relaxed">
                  {!isEnglishLang(activeLang) ? (aiReport.narrative_patient || aiReport.narrative) : aiReport.narrative}
                </pre>
              </div>
            </details>
          )}
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen bg-slate-50 dark:bg-[#070b18] flex flex-col">
      {/* ---------- Sticky Header ---------- */}
      <header className="sticky top-0 z-30 bg-white/90 dark:bg-slate-900/90 backdrop-blur border-b border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3">
          <div className="flex items-center justify-between gap-3 flex-wrap">
            <div className="min-w-0">
              <nav className="flex items-center gap-2 text-[11px] text-slate-500 dark:text-slate-400">
                <Link href="/" className="hover:text-slate-900 dark:hover:text-white">
                  {L("home", "Home", "होम")}
                </Link>
                <span className="opacity-50">/</span>
                <span className="text-slate-900 dark:text-white font-medium">
                  {L("chat_voice_intake", "Chat & Voice Intake", "चैट व वॉइस प्रवेश")}
                </span>
              </nav>
              <div className="flex items-center gap-2 mt-0.5 flex-wrap">
                <h1 className="text-base sm:text-lg font-semibold text-slate-900 dark:text-white">
                  {L("title", "Sarvam AI Medical Intake", "सर्वम AI मेडिकल प्रवेश")}
                </h1>
                <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-indigo-50 dark:bg-indigo-950/60 text-indigo-700 dark:text-indigo-300 border border-indigo-200/70 dark:border-indigo-800">
                  sarvam-105b · saaras:v4 · bulbul:v3
                </span>
                {selectedLang === "auto" && detectedLang && (
                  <span className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/60 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                    🌐 {getLanguageLabel(detectedLang)}
                  </span>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              {lastSaved && (
                <span className="hidden md:inline-flex items-center gap-1 text-[11px] text-emerald-600 dark:text-emerald-400">
                  ✓ {L("saved", "Saved", "सहेजा गया")} {lastSaved}
                </span>
              )}

              <button
                type="button"
                onClick={() => setShowReportsDrawer(v => !v)}
                className={
                  "text-xs font-medium px-3 py-1.5 rounded-lg border transition-colors " +
                  (docs.length > 0
                    ? "border-blue-300 dark:border-blue-800 bg-blue-50 dark:bg-blue-950/40 text-blue-700 dark:text-blue-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-600 dark:text-slate-300")
                }
              >
                📂 {L("prior_reports", "Prior Reports", "पुरानी रिपोर्ट्स")} ({docs.length})
              </button>

              <button
                type="button"
                onClick={() => setAutoSpeak(v => !v)}
                className={
                  "text-xs font-medium px-2.5 py-1.5 rounded-lg border transition-colors " +
                  (autoSpeak
                    ? "border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-indigo-700 dark:text-indigo-300"
                    : "border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400")
                }
              >
                {autoSpeak
                  ? `🔊 ${L("voice_on", "Voice On", "आवाज़ चालू")}`
                  : `🔇 ${L("voice_off", "Off", "बंद")}`}
              </button>

              <select
                aria-label="Intake language"
                value={selectedLang}
                onChange={e => switchLang(e.target.value)}
                className="rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 px-2.5 py-1.5 text-xs font-semibold text-slate-800 dark:text-slate-100 focus:outline-none focus:border-indigo-500"
              >
                {LANGUAGE_OPTIONS.map(opt => (
                  <option key={opt.code} value={opt.code}>
                    {opt.code === "auto" ? "🌐 Auto (Any)" : opt.nativeName}
                  </option>
                ))}
              </select>

              <button
                type="button"
                onClick={complete}
                disabled={finishing}
                className="px-3.5 py-1.5 rounded-lg text-xs font-semibold bg-gradient-to-r from-blue-600 to-indigo-600 text-white shadow-sm hover:opacity-95 disabled:opacity-50"
              >
                {L("complete_intake", "Complete Intake", "प्रवेश पूर्ण करें")} ✓
              </button>
            </div>
          </div>

          {/* Progress Bar (silent form sync indicator) */}
          <div className="mt-2.5 flex items-center gap-3">
            <div className="relative flex-1 h-1.5 rounded-full bg-slate-200 dark:bg-slate-800 overflow-hidden">
              <div
                className="absolute inset-y-0 left-0 rounded-full bg-gradient-to-r from-orange-500 via-indigo-500 to-emerald-500 transition-all duration-500"
                style={{ width: progress + "%" }}
              />
            </div>
            <span className="text-[11px] font-mono text-slate-500 dark:text-slate-400 tabular-nums">
              {completedCount}/{totalCount} ({progress}%)
            </span>
          </div>
        </div>
      </header>

      {/* ---------- Prior Reports Collapsible Panel ---------- */}
      {showReportsDrawer && (
        <section className="bg-white dark:bg-slate-900 border-b border-slate-200 dark:border-slate-800">
          <div className="max-w-4xl mx-auto px-4 sm:px-6 py-4">
            <div className="flex items-center justify-between mb-3">
              <h2 className="text-sm font-semibold text-slate-900 dark:text-white">
                {isHi ? "पुरानी रिपोर्ट्स और अपलोड किए गए दस्तावेज़" : "Prior Reports & Uploaded Documents"}
              </h2>
              <button
                type="button"
                onClick={() => docInputRef.current?.click()}
                className="text-xs font-semibold px-3 py-1 rounded-lg bg-slate-900 dark:bg-white text-white dark:text-slate-900"
              >
                + {isHi ? "पर्चा / रिपोर्ट जोड़ें" : "Upload Report"}
              </button>
            </div>
            {docs.length === 0 ? (
              <p className="text-xs text-slate-500">
                {isHi
                  ? "अभी कोई पुरानी रिपोर्ट अपलोड नहीं है। नीचे 📎 से पर्चा या रिपोर्ट अपलोड कर सकते हैं।"
                  : "No prior reports on file yet. You can attach a prescription or report anytime using 📎."}
              </p>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {docs.map(d => (
                  <div
                    key={d.id}
                    className="flex items-center justify-between gap-3 rounded-xl border border-slate-200 dark:border-slate-800 bg-slate-50 dark:bg-slate-950/60 px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="text-xs font-semibold text-slate-900 dark:text-white truncate">
                        📄 {d.filename}
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        {d.document_type || "document"} · {new Date(d.uploaded_at).toLocaleDateString()}
                        {d.verified_confidence != null
                          ? ` · AI ${Math.round(d.verified_confidence * 100)}%`
                          : ""}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setReaderDocId(d.id)}
                      className="shrink-0 text-xs font-semibold px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50"
                    >
                      📖 {L("read", "Read", "पढ़ें")}
                    </button>
                  </div>
                ))}
              </div>
            )}
          </div>
        </section>
      )}

      {/* ---------- Unified Chat Stream ---------- */}
      <div className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-6 space-y-4 pb-36">
        {/* Compact Prior Reports card in chat when returning patient has reports */}
        {docs.length > 0 && !showReportsDrawer && (
          <div className="rounded-2xl border border-blue-200 dark:border-blue-900/70 bg-blue-50/60 dark:bg-blue-950/30 p-4 flex items-center justify-between gap-3 flex-wrap">
            <div className="text-xs text-blue-900 dark:text-blue-200">
              <span className="font-semibold">
                {isHi
                  ? `आपके खाते में ${docs.length} पुरानी रिपोर्ट उपलब्ध है`
                  : `${docs.length} prior report${docs.length > 1 ? "s" : ""} on file`}
              </span>
              <span className="block text-[11px] text-blue-700/80 dark:text-blue-300/80 mt-0.5">
                {docs[0].filename}
              </span>
            </div>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setReaderDocId(docs[0].id)}
                className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-white dark:bg-slate-900 border border-blue-200 dark:border-blue-800 text-blue-700 dark:text-blue-300 hover:bg-blue-50"
              >
                📖 {isHi ? "रिपोर्ट पढ़ें" : "Read Latest"}
              </button>
              {docs.length > 1 && (
                <button
                  type="button"
                  onClick={() => setShowReportsDrawer(true)}
                  className="text-xs font-medium text-blue-700 dark:text-blue-300 hover:underline"
                >
                  {isHi ? "सभी देखें" : "View all"}
                </button>
              )}
            </div>
          </div>
        )}

        {messages.map((m, i) => {
          const isLastAssistant =
            m.role === "assistant" && i === messages.length - 1 && !chatBusy;

          return (
            <div
              key={i}
              className={"flex flex-col " + (m.role === "user" ? "items-end" : "items-start")}
            >
              <div className="flex items-end gap-2 max-w-[90%] sm:max-w-[80%]">
                <div
                  className={
                    "rounded-2xl px-4 py-3 text-sm leading-relaxed shadow-sm " +
                    (m.role === "user"
                      ? "bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                      : "bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 text-slate-800 dark:text-slate-100")
                  }
                >
                  {m.attachment ? (
                    <span className="inline-flex items-center gap-2 font-medium">
                      <span>📄</span>
                      <span>{m.content}</span>
                    </span>
                  ) : (
                    m.content
                  )}
                </div>

                {m.role === "assistant" && (
                  <button
                    type="button"
                    onClick={() => speakText(m.content, i)}
                    className="shrink-0 text-xs px-2 py-1 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-500 hover:text-indigo-600"
                    title={L("listen", "Listen", "सुनें")}
                  >
                    {speakingIdx === i ? "⏹" : "🔊"}
                  </button>
                )}
              </div>

              {/* Silently captured badges */}
              {m.extracted && m.extracted.length > 0 && (
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {m.extracted.map(qid => (
                    <span
                      key={qid}
                      className="text-[10px] font-medium px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800"
                    >
                      ✓ {qid.replace(/^q_/, "").replace(/_/g, " ")}
                    </span>
                  ))}
                </div>
              )}

              {/* Inline Prescription / Document Review Card */}
              {m.docReview && (
                <div className="mt-2 w-full max-w-lg rounded-2xl border border-indigo-200 dark:border-indigo-900 bg-white dark:bg-slate-900 p-4 shadow-sm space-y-3">
                  <div className="flex items-center justify-between gap-2">
                    <div className="flex items-center gap-2 min-w-0">
                      <span className="text-base">📋</span>
                      <span className="text-xs font-bold text-slate-900 dark:text-white truncate">
                        {m.docReview.filename}
                      </span>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      {m.docReview.verified_confidence != null && (
                        <span className="text-[10px] font-mono px-2 py-0.5 rounded-full bg-emerald-50 dark:bg-emerald-950/50 text-emerald-700 dark:text-emerald-300 border border-emerald-200 dark:border-emerald-800">
                          {Math.round(m.docReview.verified_confidence * 100)}% AI
                        </span>
                      )}
                      {m.docReview.needs_review && (
                        <span className="text-[10px] font-semibold px-2 py-0.5 rounded-full bg-amber-100 text-amber-800">
                          {isHi ? "समीक्षा हेतु" : "Needs review"}
                        </span>
                      )}
                    </div>
                  </div>

                  {m.docReview.verified?.fields?.medications &&
                    m.docReview.verified.fields.medications.length > 0 && (
                      <div className="rounded-xl bg-slate-50 dark:bg-slate-950/60 p-3 space-y-1 text-xs">
                        <div className="font-semibold text-slate-700 dark:text-slate-300">
                          {isHi ? "पहचानी गई दवाइयां:" : "Identified Medications:"}
                        </div>
                        {m.docReview.verified.fields.medications.map((med, mi) => (
                          <div key={mi} className="flex justify-between gap-2 text-slate-600 dark:text-slate-400">
                            <span>• {med.brand || med.generic}</span>
                            <span className="font-mono">
                              {[med.dose, med.frequency].filter(Boolean).join(" ")}
                            </span>
                          </div>
                        ))}
                      </div>
                    )}

                  <div className="flex items-center gap-2 flex-wrap">
                    <button
                      type="button"
                      onClick={() => setReaderDocId(m.docReview!.id)}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg border border-indigo-200 dark:border-indigo-800 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40"
                    >
                      📖 {isHi ? "पूरी रिपोर्ट पढ़ें" : "Read Full Report"}
                    </button>
                    <button
                      type="button"
                      onClick={complete}
                      className="text-xs font-semibold px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white"
                    >
                      ✓ {L("complete_intake", "Complete Intake", "प्रवेश पूर्ण करें")}
                    </button>
                  </div>
                </div>
              )}

              {/* Pre-defined Clickable Options directly inside chat for the active question */}
              {isLastAssistant && activeQuestion && (
                <div className="mt-2.5 max-w-xl">
                  {activeQuestion.type === "text" && messages.length <= 1 && (
                    <div className="flex flex-wrap gap-2">
                      {STARTER_PROMPTS[isHi ? "hi" : "en"].map((sample, si) => (
                        <button
                          key={si}
                          type="button"
                          onClick={() => sendIntakeChat(sample, "chat")}
                          className="text-left text-xs px-3 py-2 rounded-xl border border-indigo-200 dark:border-indigo-800 bg-white dark:bg-slate-900 text-indigo-700 dark:text-indigo-300 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-colors"
                        >
                          “{sample}”
                        </button>
                      ))}
                    </div>
                  )}

                  {(activeQuestion.type === "single_choice" ||
                    activeQuestion.type === "yes_no" ||
                    activeQuestion.type === "duration") && (
                    <div className="flex flex-wrap gap-2">
                      {activeQuestion.options.map((opt, oi) => (
                        <button
                          key={oi}
                          type="button"
                          onClick={() =>
                            sendIntakeChat(opt.label, "chat", activeQuestion.id, opt.value)
                          }
                          className="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-xs sm:text-sm font-medium text-slate-800 dark:text-slate-100 hover:border-indigo-500 hover:bg-indigo-50 dark:hover:bg-indigo-950/40 transition-all active:scale-[0.98]"
                        >
                          {opt.label}
                        </button>
                      ))}
                    </div>
                  )}

                  {activeQuestion.type === "multi_choice" && (
                    <div className="space-y-2">
                      <div className="flex flex-wrap gap-2">
                        {activeQuestion.options.map((opt, oi) => {
                          const valStr = String(opt.value);
                          const selected = multiSelected.includes(valStr);
                          return (
                            <button
                              key={oi}
                              type="button"
                              onClick={() =>
                                setMultiSelected(prev =>
                                  selected ? prev.filter(x => x !== valStr) : [...prev, valStr]
                                )
                              }
                              className={
                                "px-3.5 py-2 rounded-xl border text-xs sm:text-sm font-medium transition-all " +
                                (selected
                                  ? "border-indigo-600 bg-indigo-600 text-white shadow-sm"
                                  : "border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 text-slate-700 dark:text-slate-200 hover:border-indigo-400")
                              }
                            >
                              {selected ? "✓ " : ""}
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      {multiSelected.length > 0 && (
                        <button
                          type="button"
                          onClick={() => {
                            const labels = activeQuestion.options
                              .filter(o => multiSelected.includes(String(o.value)))
                              .map(o => o.label);
                            sendIntakeChat(
                              labels.join(", "),
                              "chat",
                              activeQuestion.id,
                              multiSelected
                            );
                          }}
                          className="px-4 py-2 rounded-xl text-xs font-semibold bg-slate-900 dark:bg-white text-white dark:text-slate-900"
                        >
                          {L("confirm_selection", "Confirm Selection", "चयन की पुष्टि करें")} ({multiSelected.length})
                        </button>
                      )}
                    </div>
                  )}
                </div>
              )}

              {/* End-of-Intake Actions: Upload Prescription or Complete */}
              {isLastAssistant && readyToComplete && !m.docReview && (
                <div className="mt-2.5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => docInputRef.current?.click()}
                    disabled={uploadingDoc || processingDoc}
                    className="px-4 py-2 rounded-xl border border-indigo-300 dark:border-indigo-700 bg-indigo-50 dark:bg-indigo-950/50 text-xs font-semibold text-indigo-700 dark:text-indigo-300 hover:bg-indigo-100"
                  >
                    📎 {L("upload_report", "Upload Prescription / Lab Report", "पर्चा / लैब रिपोर्ट अपलोड करें")}
                  </button>
                  <button
                    type="button"
                    onClick={complete}
                    disabled={finishing}
                    className="px-4 py-2 rounded-xl bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold shadow-sm"
                  >
                    ✓ {L("skip_and_complete", "Complete Intake & View Report", "स्किप करें और रिपोर्ट बनाएं")}
                  </button>
                </div>
              )}
            </div>
          );
        })}

        {(chatBusy || uploadingDoc || processingDoc) && (
          <div className="flex items-center gap-2 text-xs text-slate-500 dark:text-slate-400">
            <span className="w-3.5 h-3.5 rounded-full border-2 border-slate-300 border-t-indigo-500 animate-spin" />
            {processingDoc
              ? (isHi
                  ? "PaddleOCR और MedGemma से पर्चे की समीक्षा हो रही है..."
                  : "Reviewing prescription with PaddleOCR & MedGemma...")
              : uploadingDoc
              ? (isHi ? "दस्तावेज़ अपलोड हो रहा है..." : "Uploading document...")
              : L("thinking", "Sarvam AI is updating your intake...", "सर्वम AI सोच रहा है...")}
          </div>
        )}

        {(err || chatErr) && (
          <div className="rounded-xl border border-red-200 dark:border-red-900 bg-red-50 dark:bg-red-950/40 px-4 py-2.5 text-xs text-red-700 dark:text-red-300">
            {err || chatErr}
          </div>
        )}

        <div ref={bottomRef} />
      </div>

      {/* ---------- Sticky Bottom Chat + Voice + Prescription Bar ---------- */}
      <div className="fixed bottom-0 left-0 right-0 z-30 bg-white/95 dark:bg-slate-900/95 backdrop-blur border-t border-slate-200 dark:border-slate-800">
        <div className="max-w-4xl mx-auto px-4 sm:px-6 py-3">
          <form
            onSubmit={e => {
              e.preventDefault();
              sendIntakeChat(chatInput, "chat");
            }}
            className="flex items-center gap-2"
          >
            <input
              ref={docInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp,application/pdf"
              className="hidden"
              onChange={e => {
                const f = e.target.files?.[0];
                if (f) uploadAndReviewPrescription(f);
                e.target.value = "";
              }}
            />
            <button
              type="button"
              onClick={() => docInputRef.current?.click()}
              disabled={uploadingDoc || processingDoc}
              title={isHi ? "पर्चा या रिपोर्ट अपलोड करें" : "Attach prescription or report"}
              className="shrink-0 px-3 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 text-slate-700 dark:text-slate-200 hover:bg-slate-50 dark:hover:bg-slate-800 text-sm disabled:opacity-50"
            >
              📎
            </button>

            <input
              type="text"
              value={chatInput}
              onChange={e => setChatInput(e.target.value)}
              disabled={chatBusy}
              placeholder={L(
                "input_placeholder",
                "Speak or type in any language...",
                "यहाँ लिखें या माइक से बोलें..."
              )}
              className="flex-1 min-w-0 rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-950 px-4 py-2.5 text-sm text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/10"
            />

            <MicButton
              language={selectedLang}
              autoDetect={selectedLang === "auto"}
              disabled={chatBusy}
              onResult={(text: string, _conf: number, sttLang?: string) => {
                if (text.trim()) sendIntakeChat(text, "voice", undefined, undefined, sttLang);
              }}
              labels={{
                speak: L("speak", "Speak", "बोलें"),
                stop: L("stop", "Stop", "रोकें"),
                listening: L("listening", "Listening", "सुन रहे"),
                error: L("mic_error", "Mic error", "माइक त्रुटि"),
              }}
            />

            <button
              type="submit"
              disabled={chatBusy || !chatInput.trim()}
              className="shrink-0 px-4 py-2.5 rounded-xl text-sm font-semibold bg-indigo-600 hover:bg-indigo-700 text-white transition-colors disabled:opacity-50"
            >
              {L("send", "Send", "भेजें")}
            </button>
          </form>
        </div>
      </div>

      {/* Document Reader Modal (Prior Reports + Uploaded Prescriptions) */}
      <DocumentReaderModal
        documentId={readerDocId}
        lang={lang}
        onClose={() => setReaderDocId(null)}
      />
    </main>
  );
}

function stageState(current: string, stage: string): "pending" | "active" | "done" {
  const order = ["saving", "timeline", "ai", "done"];
  const ci = order.indexOf(current);
  const si = order.indexOf(stage);
  if (current === "error") return "pending";
  if (ci > si) return "done";
  if (ci === si) return "active";
  return "pending";
}

function StageRow({ label, state }: { label: string; state: "pending" | "active" | "done" }) {
  return (
    <li className="flex items-center gap-3">
      <span
        className={
          "w-6 h-6 rounded-full flex items-center justify-center shrink-0 transition-all " +
          (state === "done"
            ? "bg-emerald-500 text-white"
            : state === "active"
            ? "border-2 border-blue-500 bg-blue-50 dark:bg-blue-950/40"
            : "border-2 border-slate-200 dark:border-slate-700 bg-transparent")
        }
      >
        {state === "done" ? (
          "✓"
        ) : state === "active" ? (
          <span className="w-3 h-3 rounded-full border-2 border-blue-500 border-t-transparent animate-spin" />
        ) : null}
      </span>
      <span
        className={
          "text-sm " +
          (state === "pending"
            ? "text-slate-400 dark:text-slate-500"
            : state === "active"
            ? "text-slate-900 dark:text-white font-medium"
            : "text-slate-700 dark:text-slate-300")
        }
      >
        {label}
      </span>
    </li>
  );
}
