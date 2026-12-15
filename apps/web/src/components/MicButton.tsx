"use client";
import { useRef, useState } from "react";

type Props = {
  language?: string;
  autoDetect?: boolean;
  onResult: (text: string, confidence: number, detectedLanguage?: string) => void;
  disabled?: boolean;
  labels?: { speak?: string; stop?: string; listening?: string; error?: string };
};

export default function MicButton({
  language = "auto",
  autoDetect = true,
  onResult,
  disabled,
  labels,
}: Props) {
  const [recording, setRecording] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  async function start() {
    setErr(null);
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
      });
      streamRef.current = stream;
      const preferredMime =
        typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm;codecs=opus")
          ? "audio/webm;codecs=opus"
          : typeof MediaRecorder !== "undefined" && MediaRecorder.isTypeSupported("audio/webm")
          ? "audio/webm"
          : undefined;
      const mr = preferredMime
        ? new MediaRecorder(stream, { mimeType: preferredMime })
        : new MediaRecorder(stream);
      mediaRecorderRef.current = mr;
      chunksRef.current = [];
      mr.ondataavailable = e => { if (e.data.size > 0) chunksRef.current.push(e.data); };
      mr.onstop = async () => {
        setRecording(false);
        streamRef.current?.getTracks().forEach(t => t.stop());
        streamRef.current = null;
        const mime = mr.mimeType || preferredMime || "audio/webm";
        const blob = new Blob(chunksRef.current, { type: mime });
        await upload(blob);
      };
      mr.start();
      setRecording(true);
    } catch (e: any) {
      setErr("Mic error: " + (e?.message ?? String(e)));
    }
  }

  function stop() {
    mediaRecorderRef.current?.stop();
  }

  async function upload(blob: Blob) {
    setBusy(true);
    try {
      const fd = new FormData();
      fd.append("file", blob, "clip.webm");
      fd.append("language", language || "auto");
      fd.append("auto_detect", autoDetect ? "true" : "false");
      const r = await fetch("/api/v1/speech/transcribe", { method: "POST", body: fd });
      if (!r.ok) throw new Error(await r.text());
      const j = await r.json();
      onResult(j.text ?? "", j.confidence ?? 0, j.language_code || j.language);
    } catch (e: any) {
      setErr((labels?.error ?? "Transcribe error") + ": " + (e?.message ?? String(e)));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="inline-flex items-center gap-2">
      {!recording ? (
        <button
          type="button"
          onClick={start}
          disabled={disabled || busy}
          className="px-3 py-1 text-sm rounded border border-slate-300 hover:bg-slate-50 disabled:opacity-50"
          title="Speak your answer"
        >
          {busy ? (labels?.listening ?? "…") : (labels?.speak ? `🎤 ${labels.speak}` : "🎤 Speak")}
        </button>
      ) : (
        <button
          type="button"
          onClick={stop}
          className="px-3 py-1 text-sm rounded bg-red-600 text-white animate-pulse"
        >
          {labels?.stop ? `■ ${labels.stop}` : "■ Stop"}
        </button>
      )}
      {err && <span className="text-xs text-red-600">{err}</span>}
    </div>
  );
}