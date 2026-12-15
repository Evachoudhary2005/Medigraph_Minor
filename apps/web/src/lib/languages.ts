export type LanguageOption = {
  code: string;
  short: string;
  name: string;
  nativeName: string;
  ttsSupported: boolean;
};

export const LANGUAGE_OPTIONS: LanguageOption[] = [
  { code: "auto", short: "auto", name: "Auto-detect", nativeName: "Auto (Any Language)", ttsSupported: true },
  { code: "en-IN", short: "en", name: "English", nativeName: "English", ttsSupported: true },
  { code: "hi-IN", short: "hi", name: "Hindi", nativeName: "हिन्दी", ttsSupported: true },
  { code: "bn-IN", short: "bn", name: "Bengali", nativeName: "বাংলা", ttsSupported: true },
  { code: "ta-IN", short: "ta", name: "Tamil", nativeName: "தமிழ்", ttsSupported: true },
  { code: "te-IN", short: "te", name: "Telugu", nativeName: "తెలుగు", ttsSupported: true },
  { code: "mr-IN", short: "mr", name: "Marathi", nativeName: "मराठी", ttsSupported: true },
  { code: "gu-IN", short: "gu", name: "Gujarati", nativeName: "ગુજરાતી", ttsSupported: true },
  { code: "kn-IN", short: "kn", name: "Kannada", nativeName: "ಕನ್ನಡ", ttsSupported: true },
  { code: "ml-IN", short: "ml", name: "Malayalam", nativeName: "മലയാളം", ttsSupported: true },
  { code: "pa-IN", short: "pa", name: "Punjabi", nativeName: "ਪੰਜਾਬੀ", ttsSupported: true },
  { code: "od-IN", short: "od", name: "Odia", nativeName: "ଓଡ଼ିଆ", ttsSupported: true },
  { code: "ur-IN", short: "ur", name: "Urdu", nativeName: "اردو", ttsSupported: false },
  { code: "as-IN", short: "as", name: "Assamese", nativeName: "অসমীয়া", ttsSupported: false },
  { code: "ne-IN", short: "ne", name: "Nepali", nativeName: "नेपाली", ttsSupported: false },
];

export function normalizeLangCode(raw?: string | null): string {
  if (!raw) return "auto";
  const trimmed = raw.trim();
  const low = trimmed.toLowerCase();
  if (low === "auto" || low === "unknown") return "auto";
  const found = LANGUAGE_OPTIONS.find(
    o => o.code.toLowerCase() === low || o.short.toLowerCase() === low
  );
  if (found) return found.code;
  const base = low.split("-")[0];
  const byBase = LANGUAGE_OPTIONS.find(o => o.short.toLowerCase() === base);
  return byBase ? byBase.code : trimmed;
}

export function getLanguageOption(code?: string | null): LanguageOption | undefined {
  if (!code) return undefined;
  const norm = normalizeLangCode(code).toLowerCase();
  return LANGUAGE_OPTIONS.find(o => o.code.toLowerCase() === norm || o.short.toLowerCase() === norm);
}

export function getLanguageLabel(code?: string | null): string {
  const opt = getLanguageOption(code);
  if (!opt) return code || "English";
  if (opt.code === "auto") return opt.nativeName;
  return opt.nativeName === opt.name ? opt.name : `${opt.nativeName} (${opt.name})`;
}

export function isHindiLang(code?: string | null): boolean {
  return normalizeLangCode(code).toLowerCase().startsWith("hi");
}

export function isEnglishLang(code?: string | null): boolean {
  const norm = normalizeLangCode(code).toLowerCase();
  return norm === "auto" || norm.startsWith("en");
}

export function stopBrowserSpeech(): void {
  if (typeof window !== "undefined" && "speechSynthesis" in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {}
  }
}

export function speakWithBrowserFallback(
  text: string,
  langCode: string,
  onEnd: () => void
): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    return false;
  }
  try {
    window.speechSynthesis.cancel();
    const utt = new SpeechSynthesisUtterance(text);
    const norm = normalizeLangCode(langCode);
    utt.lang = norm === "auto" ? "en-IN" : norm;
    utt.onend = onEnd;
    utt.onerror = onEnd;
    window.speechSynthesis.speak(utt);
    return true;
  } catch {
    return false;
  }
}
