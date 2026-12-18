/**
 * Browser speech helpers. Web Speech audio is not uploaded by What Next.
 * Markdown is stripped so punctuation used for formatting is not read aloud.
 */

type SpeechListener = (activeId: string | null, problem: string | null, problemId: string | null) => void;

let speechToken = 0;
let activeSpeechId: string | null = null;
let speechProblem: string | null = null;
let speechProblemId: string | null = null;
const listeners = new Set<SpeechListener>();

function notify() {
  for (const listener of listeners) listener(activeSpeechId, speechProblem, speechProblemId);
}

function failSpeech(id: string) {
  activeSpeechId = null;
  speechProblem = "This browser can’t play speech aloud right now. You can keep reading.";
  speechProblemId = id;
  notify();
}

export function markdownToSpeech(markdown: string): string {
  return markdown
    .replace(/```[\s\S]*?```/g, " ")
    .replace(/`([^`]+)`/g, "$1")
    .replace(/!\[[^\]]*]\([^)]*\)/g, " ")
    .replace(/\[([^\]]+)]\(([^)]*)\)/g, "$1")
    .replace(/https?:\/\/\S+/g, " ")
    .replace(/^#{1,6}\s+/gm, "")
    .replace(/^\s*>\s?/gm, "")
    .replace(/^\s*[-*+]\s+/gm, "")
    .replace(/^\s*\d+\.\s+/gm, "")
    .replace(/[*_~#]+/g, "")
    .replace(/\s+/g, " ")
    .trim();
}

export function speechOutputSupported(): boolean {
  return typeof window !== "undefined" && "speechSynthesis" in window && typeof SpeechSynthesisUtterance !== "undefined";
}

export function speechInputSupported(): boolean {
  if (typeof window === "undefined") return false;
  const candidate = window as Window & {
    SpeechRecognition?: unknown;
    webkitSpeechRecognition?: unknown;
  };
  return Boolean(candidate.SpeechRecognition || candidate.webkitSpeechRecognition);
}

export function subscribeSpeech(listener: SpeechListener): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function stopSpeaking(): void {
  speechToken += 1;
  activeSpeechId = null;
  speechProblem = null;
  speechProblemId = null;
  if (typeof window !== "undefined" && window.speechSynthesis) {
    window.speechSynthesis.cancel();
  }
  notify();
}

export function speakMessage(id: string, text: string, onend?: () => void): boolean {
  if (activeSpeechId === id) {
    stopSpeaking();
    return true;
  }
  if (!speechOutputSupported()) {
    activeSpeechId = null;
    speechProblem = "Speech playback is not available in this browser.";
    speechProblemId = id;
    notify();
    return false;
  }
  const spoken = markdownToSpeech(text);
  if (!spoken) return false;

  speechToken += 1;
  const token = speechToken;
  speechProblem = null;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(spoken);
  utterance.lang = document.documentElement.lang || "en-US";
  utterance.rate = 1;
  const voices = window.speechSynthesis.getVoices();
  const english = voices.find((voice) => voice.lang.toLowerCase().startsWith("en"));
  if (english) utterance.voice = english;
  utterance.onend = () => {
    if (token !== speechToken) return;
    activeSpeechId = null;
    notify();
    onend?.();
  };
  utterance.onerror = () => {
    if (token !== speechToken) return;
    failSpeech(id);
  };
  activeSpeechId = id;
  notify();
  try {
    window.speechSynthesis.speak(utterance);
  } catch {
    failSpeech(id);
    return false;
  }
  window.setTimeout(() => {
    if (token !== speechToken) return;
    const synth = window.speechSynthesis;
    if (!synth.speaking && !synth.pending) failSpeech(id);
  }, 400);
  return true;
}
