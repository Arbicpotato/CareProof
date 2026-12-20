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
  abort?: () => void;
}

export function isSpeechRecognitionSupported(): boolean {
  if (typeof window === "undefined") return false;
  const w = window as unknown as { SpeechRecognition?: unknown; webkitSpeechRecognition?: unknown };
  return Boolean(w.SpeechRecognition || w.webkitSpeechRecognition);
}

const SPEECH_ERROR_MESSAGES: Record<string, string> = {
  "not-allowed": "Microphone permission was denied. Allow mic access in your browser address bar.",
  "service-not-allowed": "Speech service is blocked by browser settings.",
  "audio-capture": "No microphone was detected. Check your mic connection.",
  "no-speech": "No speech heard. Please click Speak and try again.",
  "network": "Speech recognition needs an active internet connection.",
  "aborted": "Voice input stopped.",
};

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
    params.onError?.("Voice input requires Chrome or Edge. Please type your symptoms.");
    return null;
  }

  const rec = new Ctor();
  rec.lang = params.lang || "en-IN";
  rec.interimResults = false;
  rec.maxAlternatives = 1;

  rec.onresult = (ev) => {
    const transcript = ev.results?.[0]?.[0]?.transcript?.trim();
    if (transcript) {
      params.onResult(transcript);
    } else {
      params.onError?.("Could not understand speech. Please try again.");
    }
  };
  rec.onerror = (ev) => {
    const code = ev.error || "";
    params.onError?.(SPEECH_ERROR_MESSAGES[code] || `Voice recognition error (${code || "unknown"}).`);
  };
  rec.onend = () => {
    params.onEnd?.();
  };

  try {
    rec.start();
  } catch (err) {
    params.onError?.(
      err instanceof Error ? `Could not start microphone: ${err.message}` : "Could not start microphone."
    );
    params.onEnd?.();
    return null;
  }

  return () => {
    try {
      rec.stop();
    } catch {
      try {
        rec.abort?.();
      } catch {
        // Ignore already stopped
      }
    }
  };
}

const LANG_CODE_MAP: Record<string, string> = {
  English: "en-IN",
  Hindi: "hi-IN",
  Marathi: "mr-IN",
  Tamil: "ta-IN",
  Telugu: "te-IN",
  Bengali: "bn-IN",
  Gujarati: "gu-IN",
};

function pickVoice(targetLang: string): SpeechSynthesisVoice | null {
  const voices = window.speechSynthesis.getVoices();
  if (!voices.length) return null;
  const lower = targetLang.toLowerCase();
  const base = lower.split("-")[0];
  return (
    voices.find((v) => v.lang.toLowerCase() === lower) ||
    voices.find((v) => v.lang.toLowerCase().startsWith(base)) ||
    // Fallback: Marathi (mr-IN) often isn't installed on Windows; Hindi (hi-IN) reads Devanagari best
    (base === "mr" ? voices.find((v) => v.lang.toLowerCase().startsWith("hi")) : undefined) ||
    null
  );
}

export function speakText(text: string, lang: string = "en-IN"): boolean {
  if (typeof window === "undefined" || !("speechSynthesis" in window) || !text.trim()) {
    return false;
  }
  const targetLang = LANG_CODE_MAP[lang] || lang;
  const doSpeak = () => {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.lang = targetLang;
    utter.rate = 0.92;
    const voice = pickVoice(targetLang);
    if (voice) {
      utter.voice = voice;
      utter.lang = voice.lang;
    }
    window.speechSynthesis.speak(utter);
  };

  if (window.speechSynthesis.getVoices().length === 0) {
    window.speechSynthesis.onvoiceschanged = () => {
      window.speechSynthesis.onvoiceschanged = null;
      doSpeak();
    };
    // Still attempt immediately in case browser fires no voiceschanged event
    setTimeout(() => {
      if (window.speechSynthesis.getVoices().length === 0) doSpeak();
    }, 150);
  } else {
    doSpeak();
  }
  return true;
}
