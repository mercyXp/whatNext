"use client";

import { useEffect, useRef, useState } from "react";
import { CommitStrategy, useScribe } from "@elevenlabs/react";
import { speechInputSupported, stopSpeaking } from "@/lib/speech";

export type RecordingState = "idle" | "requesting" | "recording" | "processing" | "ready" | "failed" | "cancelled";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";

type SpeechResultEvent = {
  resultIndex: number;
  results: ArrayLike<{ isFinal: boolean; 0: { transcript: string } }>;
};

type BrowserRecognition = {
  continuous: boolean;
  interimResults: boolean;
  lang: string;
  onresult: ((event: SpeechResultEvent) => void) | null;
  onerror: ((event: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
  abort: () => void;
};

type VoiceSessionOptions = {
  draft: string;
  setDraft: (value: string) => void;
  disabled: boolean;
  handsFree: boolean;
  onHandsFreeUtterance: (text: string) => void;
};

function recognitionCtor(): (new () => BrowserRecognition) | null {
  if (typeof window === "undefined") return null;
  const candidate = window as Window & {
    SpeechRecognition?: new () => BrowserRecognition;
    webkitSpeechRecognition?: new () => BrowserRecognition;
  };
  return candidate.SpeechRecognition ?? candidate.webkitSpeechRecognition ?? null;
}

function joinParts(parts: string[]) {
  return parts.map((part) => part.trim()).filter(Boolean).join(" ");
}

export function useVoiceSession({
  draft,
  setDraft,
  disabled,
  handsFree,
  onHandsFreeUtterance,
}: VoiceSessionOptions) {
  const [recordingState, setRecordingState] = useState<RecordingState>("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [waveLevel, setWaveLevel] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const [canRetryTranscription, setCanRetryTranscription] = useState(false);
  const [interim, setInterim] = useState("");
  const [inputMode, setInputMode] = useState<"browser" | "live" | "upload" | "none">("none");

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioBlobRef = useRef<Blob | null>(null);
  const cancelRecordingRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);
  const previousDraftRef = useRef("");
  const liveCommittedTextRef = useRef("");
  const livePartialTextRef = useRef("");
  const recognitionRef = useRef<BrowserRecognition | null>(null);
  const shouldListenRef = useRef(false);
  const handsFreeRef = useRef(handsFree);
  const onHandsFreeRef = useRef(onHandsFreeUtterance);
  const silenceTimerRef = useRef<number | null>(null);
  const draftRef = useRef(draft);

  useEffect(() => {
    handsFreeRef.current = handsFree;
  }, [handsFree]);
  useEffect(() => {
    onHandsFreeRef.current = onHandsFreeUtterance;
  }, [onHandsFreeUtterance]);
  useEffect(() => {
    draftRef.current = draft;
  }, [draft]);

  const scribe = useScribe({
    modelId: "scribe_v3_live",
    commitStrategy: CommitStrategy.VAD,
    vadSilenceThresholdSecs: 1.5,
    vadThreshold: 0.4,
    minSpeechDurationMs: 100,
    minSilenceDurationMs: 100,
    onPartialTranscript: ({ text }) => {
      livePartialTextRef.current = text;
      setInterim(text);
      setWaveLevel((current) => Math.max(current, 0.45));
      setDraft(joinParts([previousDraftRef.current, liveCommittedTextRef.current, text]));
    },
    onCommittedTranscript: ({ text }) => {
      liveCommittedTextRef.current = joinParts([liveCommittedTextRef.current, text]);
      livePartialTextRef.current = "";
      setInterim("");
      setWaveLevel(0.12);
      const transcript = joinParts([previousDraftRef.current, liveCommittedTextRef.current]);
      setDraft(transcript);
      scheduleHandsFree(transcript);
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Live transcription stopped unexpectedly.";
      setVoiceError(message);
      setRecordingState("failed");
    },
  });

  function clearSilenceTimer() {
    if (silenceTimerRef.current !== null) {
      window.clearTimeout(silenceTimerRef.current);
      silenceTimerRef.current = null;
    }
  }

  function scheduleHandsFree(transcript: string) {
    clearSilenceTimer();
    if (!handsFreeRef.current || !transcript.trim()) return;
    silenceTimerRef.current = window.setTimeout(() => {
      silenceTimerRef.current = null;
      if (!handsFreeRef.current) return;
      shouldListenRef.current = false;
      recognitionRef.current?.stop();
      if (scribe.isConnected) {
        scribe.commit();
        scribe.disconnect();
      }
      setRecordingState("ready");
      onHandsFreeRef.current(transcript.trim());
    }, 1600);
  }

  useEffect(() => {
    if (recordingState !== "recording") return;
    const timer = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
    const stream = streamRef.current;
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor || !stream) {
      const pulse = window.setInterval(() => {
        setWaveLevel((current) => (current > 0.55 ? 0.2 : 0.7));
      }, 280);
      return () => {
        window.clearInterval(timer);
        window.clearInterval(pulse);
      };
    }

    const context = new AudioContextConstructor();
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 128;
    const source = context.createMediaStreamSource(stream);
    source.connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    let frame = 0;
    const updateLevel = () => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) {
        const normalized = (sample - 128) / 128;
        sum += normalized * normalized;
      }
      setWaveLevel(Math.min(1, Math.sqrt(sum / samples.length) * 4));
      frame = window.requestAnimationFrame(updateLevel);
    };
    updateLevel();
    return () => {
      window.clearInterval(timer);
      window.cancelAnimationFrame(frame);
      source.disconnect();
      void context.close();
    };
  }, [recordingState]);

  useEffect(() => () => {
    shouldListenRef.current = false;
    clearSilenceTimer();
    transcriptionAbortRef.current?.abort();
    recognitionRef.current?.abort();
    streamRef.current?.getTracks().forEach((track) => track.stop());
    stopSpeaking();
  }, []);

  function stopStream() {
    streamRef.current?.getTracks().forEach((track) => track.stop());
    streamRef.current = null;
  }

  async function transcribe(blob: Blob) {
    setRecordingState("processing");
    setVoiceError("");
    const controller = new AbortController();
    transcriptionAbortRef.current = controller;
    try {
      const formData = new FormData();
      const extension = blob.type.includes("mp4") ? "m4a" : "webm";
      formData.append("audio", blob, `response.${extension}`);
      const response = await fetch(`${API_URL}/api/v1/speech/transcribe`, {
        method: "POST",
        body: formData,
        signal: controller.signal,
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.detail || "We couldn't transcribe that recording.");
      }
      setDraft(result.text);
      setInterim("");
      audioBlobRef.current = null;
      setCanRetryTranscription(false);
      setRecordingState("ready");
      if (handsFreeRef.current && result.text.trim()) onHandsFreeRef.current(result.text.trim());
    } catch (error) {
      if (controller.signal.aborted) return;
      setVoiceError(error instanceof Error ? error.message : "We couldn't transcribe that recording.");
      setRecordingState("failed");
    } finally {
      if (transcriptionAbortRef.current === controller) transcriptionAbortRef.current = null;
    }
  }

  async function startBatchRecording() {
    if (disabled) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("This browser can't use speech recognition, and recording isn't available either. You can keep typing.");
      setInputMode("none");
      setRecordingState("failed");
      return;
    }
    cancelRecordingRef.current = false;
    previousDraftRef.current = draftRef.current;
    setVoiceError("");
    setRecordingSeconds(0);
    setInputMode("upload");
    setRecordingState("requesting");
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (cancelRecordingRef.current) {
        stream.getTracks().forEach((track) => track.stop());
        setRecordingState("cancelled");
        return;
      }
      streamRef.current = stream;
      chunksRef.current = [];
      const recorder = new MediaRecorder(stream);
      recorderRef.current = recorder;
      recorder.ondataavailable = (event) => {
        if (event.data.size > 0) chunksRef.current.push(event.data);
      };
      recorder.onerror = () => {
        stopStream();
        setVoiceError("Recording stopped unexpectedly. You can try again or type your response.");
        setRecordingState("failed");
      };
      recorder.onstop = () => {
        stopStream();
        if (cancelRecordingRef.current) {
          chunksRef.current = [];
          audioBlobRef.current = null;
          setCanRetryTranscription(false);
          setRecordingState("cancelled");
          return;
        }
        const blob = new Blob(chunksRef.current, { type: recorder.mimeType || "audio/webm" });
        chunksRef.current = [];
        if (!blob.size) {
          setVoiceError("No audio was captured. Please try recording again.");
          setRecordingState("failed");
          return;
        }
        audioBlobRef.current = blob;
        setCanRetryTranscription(true);
        void transcribe(blob);
      };
      recorder.start();
      setRecordingState("recording");
    } catch {
      stopStream();
      if (cancelRecordingRef.current) {
        setRecordingState("cancelled");
        return;
      }
      setVoiceError("Microphone access wasn’t granted. You can allow it in the browser settings, or type instead.");
      setRecordingState("failed");
    }
  }

  function startBrowserRecognition() {
    const Ctor = recognitionCtor();
    if (!Ctor) return false;
    stopSpeaking();
    previousDraftRef.current = draftRef.current;
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
    setInterim("");
    setVoiceError("");
    setRecordingSeconds(0);
    setCanRetryTranscription(false);
    setInputMode("browser");
    const recognition = new Ctor();
    recognition.continuous = true;
    recognition.interimResults = true;
    recognition.lang = document.documentElement.lang || "en-US";
    recognition.onresult = (event) => {
      let finalText = "";
      let partial = "";
      for (let index = 0; index < event.results.length; index += 1) {
        const piece = event.results[index][0]?.transcript ?? "";
        if (event.results[index].isFinal) finalText = joinParts([finalText, piece]);
        else partial = joinParts([partial, piece]);
      }
      liveCommittedTextRef.current = finalText;
      livePartialTextRef.current = partial;
      setInterim(partial);
      setWaveLevel(partial ? 0.8 : 0.35);
      const transcript = joinParts([previousDraftRef.current, finalText, partial]);
      setDraft(transcript);
      if (finalText && !partial) scheduleHandsFree(joinParts([previousDraftRef.current, finalText]));
      else clearSilenceTimer();
    };
    recognition.onerror = (event) => {
      if (event.error === "aborted" || event.error === "no-speech") return;
      shouldListenRef.current = false;
      if (event.error === "not-allowed" || event.error === "audio-capture") {
        setVoiceError("Microphone access wasn’t granted. You can allow it in the browser settings, or type instead.");
        setRecordingState("failed");
        return;
      }
      setVoiceError("Browser speech recognition stopped. You can try again, or type instead.");
      setRecordingState(liveCommittedTextRef.current ? "ready" : "failed");
    };
    recognition.onend = () => {
      if (shouldListenRef.current) {
        try {
          recognition.start();
          return;
        } catch {
          shouldListenRef.current = false;
        }
      }
      const transcript = joinParts([previousDraftRef.current, liveCommittedTextRef.current, livePartialTextRef.current]);
      if (transcript) setDraft(transcript);
      setInterim("");
      setRecordingState((current) => (current === "cancelled" || current === "failed" ? current : transcript.trim() ? "ready" : "idle"));
    };
    recognitionRef.current = recognition;
    shouldListenRef.current = true;
    setRecordingState("recording");
    try {
      recognition.start();
      return true;
    } catch {
      shouldListenRef.current = false;
      return false;
    }
  }

  async function startLiveTranscription() {
    if (!navigator.mediaDevices?.getUserMedia) return false;
    previousDraftRef.current = draftRef.current;
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
    setInterim("");
    setVoiceError("");
    setRecordingSeconds(0);
    setInputMode("live");
    setRecordingState("requesting");
    try {
      const response = await fetch(`${API_URL}/api/v1/speech/realtime-token`, { method: "POST" });
      const result = await response.json();
      if (!response.ok) throw new Error(result.detail || "Live transcription is unavailable.");
      await scribe.connect({
        token: result.token,
        modelId: "scribe_v3_live",
        commitStrategy: CommitStrategy.VAD,
        vadSilenceThresholdSecs: 1.5,
        vadThreshold: 0.4,
        minSpeechDurationMs: 100,
        minSilenceDurationMs: 100,
        microphone: { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
        previousText: draftRef.current.trim().slice(-50),
      });
      setRecordingState("recording");
      return true;
    } catch (error) {
      const message = error instanceof Error ? error.message : "";
      if (message.includes("not configured") || message.includes("unavailable")) return false;
      setVoiceError(message || "We couldn't start live transcription.");
      setRecordingState("failed");
      return true;
    }
  }

  async function startRecording() {
    if (disabled || recordingState === "recording" || recordingState === "processing" || recordingState === "requesting") return;
    stopSpeaking();
    if (speechInputSupported() && startBrowserRecognition()) return;
    const liveHandled = await startLiveTranscription();
    if (liveHandled) return;
    await startBatchRecording();
  }

  function stopRecording() {
    clearSilenceTimer();
    shouldListenRef.current = false;
    if (recognitionRef.current) {
      recognitionRef.current.stop();
      const transcript = joinParts([previousDraftRef.current, liveCommittedTextRef.current, livePartialTextRef.current]);
      setDraft(transcript);
      setInterim("");
      setRecordingState(transcript.trim() ? "ready" : "idle");
      return;
    }
    if (scribe.isConnected) {
      scribe.commit();
      scribe.disconnect();
      const transcript = joinParts([previousDraftRef.current, liveCommittedTextRef.current, livePartialTextRef.current]);
      setDraft(transcript);
      setInterim("");
      setRecordingState(transcript.trim() ? "ready" : "idle");
      setCanRetryTranscription(false);
      return;
    }
    if (recorderRef.current?.state === "recording") recorderRef.current.stop();
  }

  function cancelVoiceInput() {
    clearSilenceTimer();
    cancelRecordingRef.current = true;
    shouldListenRef.current = false;
    if (recognitionRef.current) {
      recognitionRef.current.abort();
      recognitionRef.current = null;
      liveCommittedTextRef.current = "";
      livePartialTextRef.current = "";
      setInterim("");
      setDraft(previousDraftRef.current);
      setVoiceError("");
      setRecordingState("cancelled");
      return;
    }
    if (scribe.isConnected || scribe.status === "connecting") {
      scribe.disconnect();
      liveCommittedTextRef.current = "";
      livePartialTextRef.current = "";
      setInterim("");
      setDraft(previousDraftRef.current);
      setVoiceError("");
      setRecordingState("cancelled");
      return;
    }
    if (recordingState === "recording" && recorderRef.current?.state === "recording") {
      recorderRef.current.stop();
      return;
    }
    if (recordingState === "processing") {
      transcriptionAbortRef.current?.abort();
      audioBlobRef.current = null;
      setCanRetryTranscription(false);
      setDraft(previousDraftRef.current);
      setRecordingState("cancelled");
      return;
    }
    stopStream();
    audioBlobRef.current = null;
    setCanRetryTranscription(false);
    setDraft(previousDraftRef.current);
    setRecordingState("cancelled");
  }

  function discardRecording() {
    clearSilenceTimer();
    shouldListenRef.current = false;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    if (scribe.isConnected) scribe.disconnect();
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
    setInterim("");
    audioBlobRef.current = null;
    setCanRetryTranscription(false);
    setDraft(previousDraftRef.current);
    setVoiceError("");
    setRecordingState("idle");
  }

  function retryTranscription() {
    const blob = audioBlobRef.current;
    if (blob) void transcribe(blob);
  }

  function resetVoice() {
    clearSilenceTimer();
    shouldListenRef.current = false;
    recognitionRef.current?.abort();
    recognitionRef.current = null;
    if (scribe.isConnected) scribe.disconnect();
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
    setInterim("");
    audioBlobRef.current = null;
    setCanRetryTranscription(false);
    setVoiceError("");
    setRecordingState("idle");
  }

  const modeLabel = inputMode === "browser"
    ? "Browser speech"
    : inputMode === "live"
      ? "Live transcription"
      : inputMode === "upload"
        ? "Recorded transcription"
        : "Typing";

  return {
    recordingState,
    recordingSeconds,
    waveLevel,
    voiceError,
    canRetryTranscription,
    interim,
    modeLabel,
    listening: recordingState === "recording",
    startRecording,
    stopRecording,
    cancelVoiceInput,
    discardRecording,
    retryTranscription,
    resetVoice,
  };
}
