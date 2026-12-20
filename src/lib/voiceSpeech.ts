export type SpeechLangCode = "en-IN" | "hi-IN" | "mr-IN";

interface SpeechRecognitionAlternativeLike {
  transcript: string;
}

interface SpeechRecognitionResultLike {
  0: SpeechRecognitionAlternativeLike;
}

interface SpeechRecognitionEventLike {
  results: ArrayLike<SpeechRecognitionResultLike>;
}

interface SpeechRecognitionLike {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: SpeechRecognitionEventLike) => void) | null;
  onerror: ((ev: { error?: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

export function startVoiceRecognition(params: {
  lang?: SpeechLangCode;
  onResult: (transcript: string) => void;
  onError?: (reason: string) => void;
  onEnd?: () => void;
}): (() => void) | null {
  if (typeof window === "undefined") return null;
  const w = window as unknown as {
    SpeechRecognition?: new () => SpeechRecognitionLike;
    webkitSpeechRecognition?: new () => SpeechRecognitionLike;
  };
  const Ctor = w.SpeechRecognition || w.webkitSpeechRecognition;
  if (!Ctor) {
    params.onError?.("Voice input is not supported in this browser.");
    return null;
  }

  const rec = new Ctor();
  rec.lang = params.lang || "en-IN";
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) params.onResult(transcript);
  };
  rec.onerror = (ev) => {
    params.onError?.(ev.error || "Voice recognition error.");
  };
  rec.onend = () => {
    params.onEnd?.();
  };

  rec.start();
  return () => {
    try {
      rec.stop();
    } catch {
      // Ignore already stopped
    }
  };
}

export function speakText(text: string, lang: string = "en-IN"): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    return false;
  }
  window.speechSynthesis.cancel();
  const utter = new SpeechSynthesisUtterance(text);
  const map: Record<string, string> = {
    English: "en-IN",
    Hindi: "hi-IN",
    Marathi: "mr-IN",
    Tamil: "ta-IN",
    Telugu: "te-IN",
    Bengali: "bn-IN",
    Gujarati: "gu-IN",
  };
  utter.lang = map[lang] || lang;
  utter.rate = 0.95;
  window.speechSynthesis.speak(utter);
  return true;
}
