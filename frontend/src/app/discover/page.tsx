"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { CommitStrategy, useScribe } from "@elevenlabs/react";
import { BrandLogo } from "@/components/ui/brand-logo";

type Message = {
  role: "mentor" | "user";
  text: string;
  followup?: string;
};

type RecordingState =
  | "idle"
  | "requesting"
  | "recording"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled";

const questions = [
  "What feels most important to you right now: exploring a new direction, growing in your current path, or simply understanding your options?",
  "Which activities make you lose track of time or feel naturally energising?",
  "What skills do other people often ask you for help with?",
];

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const WAVE_BARS = Array.from({ length: 22 }, (_, index) => index);

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export default function DiscoverPage() {
  const [messages, setMessages] = useState<Message[]>([
    {
      role: "mentor",
      text: "Hi — I’m here to help you explore what might come next. You can start anywhere.",
      followup: "What’s happening in your life at the moment?",
    },
  ]);
  const [draft, setDraft] = useState("");
  const [turn, setTurn] = useState(0);
  const [recordingState, setRecordingState] = useState<RecordingState>("idle");
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const [waveLevel, setWaveLevel] = useState(0);
  const [voiceError, setVoiceError] = useState("");
  const [canRetryTranscription, setCanRetryTranscription] = useState(false);

  const recorderRef = useRef<MediaRecorder | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const audioBlobRef = useRef<Blob | null>(null);
  const cancelRecordingRef = useRef(false);
  const transcriptionAbortRef = useRef<AbortController | null>(null);
  const previousDraftRef = useRef("");
  const liveCommittedTextRef = useRef("");
  const livePartialTextRef = useRef("");
  const bottomRef = useRef<HTMLDivElement>(null);

  const scribe = useScribe({
    modelId: "scribe_v3_live",
    commitStrategy: CommitStrategy.VAD,
    vadSilenceThresholdSecs: 1.5,
    vadThreshold: 0.4,
    minSpeechDurationMs: 100,
    minSilenceDurationMs: 100,
    onPartialTranscript: ({ text }) => {
      livePartialTextRef.current = text;
      setWaveLevel((current) => Math.max(current, 0.45));
      setDraft([previousDraftRef.current, liveCommittedTextRef.current, text]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" "));
    },
    onCommittedTranscript: ({ text }) => {
      liveCommittedTextRef.current = [liveCommittedTextRef.current, text]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" ");
      livePartialTextRef.current = "";
      setWaveLevel(0.12);
      setDraft([previousDraftRef.current, liveCommittedTextRef.current]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" "));
    },
    onError: (error) => {
      const message = error instanceof Error ? error.message : "Live transcription stopped unexpectedly.";
      setVoiceError(message);
      setRecordingState("failed");
    },
  });

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: "smooth", block: "end" });
  }, [messages]);

  useEffect(() => {
    if (recordingState !== "recording") return;
    const timer = window.setInterval(() => setRecordingSeconds((seconds) => seconds + 1), 1000);
    const AudioContextConstructor = window.AudioContext;
    if (!AudioContextConstructor || !streamRef.current) {
      return () => window.clearInterval(timer);
    }

    const context = new AudioContextConstructor();
    void context.resume();
    const analyser = context.createAnalyser();
    analyser.fftSize = 128;
    const source = context.createMediaStreamSource(streamRef.current);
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
    transcriptionAbortRef.current?.abort();
    streamRef.current?.getTracks().forEach((track) => track.stop());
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
      audioBlobRef.current = null;
      setCanRetryTranscription(false);
      setRecordingState("ready");
    } catch (error) {
      if (controller.signal.aborted) return;
      setVoiceError(error instanceof Error ? error.message : "We couldn't transcribe that recording.");
      setRecordingState("failed");
    } finally {
      if (transcriptionAbortRef.current === controller) {
        transcriptionAbortRef.current = null;
      }
    }
  }

  async function startBatchRecording() {
    if (busy) return;
    if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
      setVoiceError("Voice recording isn’t supported by this browser. You can type your response instead.");
      setRecordingState("failed");
      return;
    }

    cancelRecordingRef.current = false;
    previousDraftRef.current = draft;
    setVoiceError("");
    setRecordingSeconds(0);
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
      setVoiceError("Microphone access wasn’t granted. You can allow access in your browser settings or type instead.");
      setRecordingState("failed");
    }
  }

  async function startRecording() {
    if (busy) return;
    if (!navigator.mediaDevices?.getUserMedia) {
      setVoiceError("Voice recording isn’t supported by this browser. You can type your response instead.");
      setRecordingState("failed");
      return;
    }

    previousDraftRef.current = draft;
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
    setVoiceError("");
    setRecordingSeconds(0);
    setRecordingState("requesting");

    try {
      const response = await fetch(`${API_URL}/api/v1/speech/realtime-token`, {
        method: "POST",
      });
      const result = await response.json();
      if (!response.ok) {
        throw new Error(result.detail || "Live transcription is unavailable.");
      }

      await scribe.connect({
        token: result.token,
        modelId: "scribe_v3_live",
        commitStrategy: CommitStrategy.VAD,
        vadSilenceThresholdSecs: 1.5,
        vadThreshold: 0.4,
        minSpeechDurationMs: 100,
        minSilenceDurationMs: 100,
        microphone: {
          echoCancellation: true,
          noiseSuppression: true,
          autoGainControl: true,
        },
        previousText: draft.trim().slice(-50),
      });
      setRecordingState("recording");
    } catch (error) {
      if (resultUnconfigured(error)) {
        await startBatchRecording();
        return;
      }
      setVoiceError(error instanceof Error ? error.message : "We couldn't start live transcription.");
      setRecordingState("failed");
    }
  }

  function resultUnconfigured(error: unknown) {
    return error instanceof Error && (
      error.message.includes("not configured") ||
      error.message.includes("unavailable")
    );
  }

  function stopRecording() {
    if (scribe.isConnected) {
      scribe.commit();
      scribe.disconnect();
      const transcript = [previousDraftRef.current, liveCommittedTextRef.current, livePartialTextRef.current]
        .map((part) => part.trim())
        .filter(Boolean)
        .join(" ");
      setDraft(transcript);
      setRecordingState(transcript.trim() ? "ready" : "idle");
      setCanRetryTranscription(false);
      return;
    }
    const recorder = recorderRef.current;
    if (recorder?.state === "recording") recorder.stop();
  }

  function cancelVoiceInput() {
    cancelRecordingRef.current = true;
    if (scribe.isConnected || scribe.status === "connecting") {
      scribe.disconnect();
      liveCommittedTextRef.current = "";
      livePartialTextRef.current = "";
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
    if (scribe.isConnected) scribe.disconnect();
    liveCommittedTextRef.current = "";
    livePartialTextRef.current = "";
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

  function submit(event: FormEvent) {
    event.preventDefault();
    if (!draft.trim() || ["requesting", "recording", "processing"].includes(recordingState)) return;
    const userMessage = draft.trim();
    setMessages((current) => [...current, { role: "user", text: userMessage }]);
    setDraft("");
    audioBlobRef.current = null;
    setVoiceError("");
    setRecordingState("idle");
    const nextTurn = turn;
    setTurn((current) => current + 1);
    window.setTimeout(() => {
      setMessages((current) => [
        ...current,
        { role: "mentor", text: "", followup: questions[nextTurn % questions.length] },
      ]);
    }, 450);
  }

  const busy = ["requesting", "recording", "processing"].includes(recordingState);
  const showVoiceStatus = recordingState !== "idle";

  return (
    <main className="min-h-screen bg-[#F7F3EC]">
      <nav className="flex h-[72px] items-center justify-between border-b border-[#E9DFF7] px-5 md:px-8">
        <BrandLogo />
        <div className="text-xs font-bold uppercase tracking-widest text-[#625A68]">Anonymous discovery</div>
      </nav>
      <div className="mx-auto grid min-h-[calc(100vh-72px)] max-w-[1100px] md:grid-cols-[220px_1fr]">
        <aside className="hidden border-r border-[#E9DFF7] px-6 py-8 md:block">
          <p className="text-xs font-bold uppercase tracking-[0.18em] text-[#625A68]">Discovery</p>
          <div className="mt-6 space-y-5 text-sm">
            <div className="font-bold">Conversation</div>
            <div className="text-[#625A68]">Your profile</div>
            <div className="text-[#625A68]">Possibilities</div>
          </div>
        </aside>
        <section className="flex min-h-[calc(100vh-72px)] flex-col">
          <div className="flex-1 space-y-6 overflow-y-auto px-5 py-8 md:px-12">
            {messages.map((message, index) => (
              <div key={index} className={`flex ${message.role === "user" ? "justify-end" : "justify-start"}`}>
                {message.role === "mentor" && <div className="mr-3 mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#A78BDB] text-xs font-bold text-white">WN</div>}
                <div                 className={`max-w-[620px] rounded-3xl px-5 py-4 ${message.role === "user" ? "rounded-br-md bg-[#E9DFF7] text-[#29213A]" : "rounded-tl-md bg-white text-[#292333]"}`}>
                  {message.text && (
                    <p className={message.role === "mentor" ? "mentor-handwriting" : "user-message"}>
                      {message.text}
                    </p>
                  )}
                  {message.followup && <p className="mentor-handwriting mentor-followup">{message.followup}</p>}
                </div>
              </div>
            ))}
            <div ref={bottomRef} />
          </div>
          <form onSubmit={submit} className="sticky bottom-0 border-t border-[#E9DFF7] bg-[#F7F3EC] p-4 pb-[max(1rem,env(safe-area-inset-bottom))] md:px-12 md:py-6">
            {showVoiceStatus && (
              <div className="mx-auto mb-3 flex max-w-[760px] flex-wrap items-center justify-between gap-3 rounded-2xl border border-[#E9DFF7] bg-white px-4 py-3" aria-live="polite">
                <div className="flex min-w-0 flex-1 items-center gap-3">
                  {recordingState === "recording" && <span className="recording-dot" aria-hidden="true" />}
                  <div className="min-w-0">
                    <p className="text-sm font-bold text-[#292333]">
                      {recordingState === "requesting" && "Waiting for microphone permission…"}
                      {recordingState === "recording" && `Recording · ${formatTime(recordingSeconds)}`}
                      {recordingState === "processing" && "Transcribing your recording…"}
                      {recordingState === "ready" && "Transcript ready — review and edit it below."}
                      {recordingState === "failed" && "We couldn’t transcribe that recording."}
                      {recordingState === "cancelled" && "Recording cancelled."}
                    </p>
                    {recordingState === "recording" && (
                      <div className="voice-waveform" role="img" aria-label="Live microphone audio level">
                        {WAVE_BARS.map((bar) => (
                          <span
                            key={bar}
                            style={{
                              "--bar-height": `${Math.max(4, (0.12 + waveLevel * (0.25 + Math.abs(Math.sin(bar * 1.7)) * 0.75)) * 28)}px`,
                            } as CSSProperties}
                          />
                        ))}
                      </div>
                    )}
                    {recordingState === "failed" && voiceError && <p className="mt-1 text-xs leading-5 text-[#625A68]">{voiceError}</p>}
                  </div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  {recordingState === "recording" && (
                    <button type="button" onClick={cancelVoiceInput} className="voice-text-button">Cancel</button>
                  )}
                  {(recordingState === "requesting" || recordingState === "processing") && (
                    <button type="button" onClick={cancelVoiceInput} className="voice-text-button">Cancel</button>
                  )}
                  {recordingState === "recording" && (
                    <button type="button" onClick={stopRecording} className="voice-stop-button" aria-label="Stop recording">Stop</button>
                  )}
                  {recordingState === "failed" && canRetryTranscription && (
                    <button type="button" onClick={retryTranscription} className="voice-text-button">Retry</button>
                  )}
                  {(recordingState === "ready" || recordingState === "failed" || recordingState === "cancelled") && (
                    <button type="button" onClick={discardRecording} className="voice-text-button">
                      {recordingState === "ready" ? "Discard" : "Dismiss"}
                    </button>
                  )}
                </div>
              </div>
            )}
            <div className="mx-auto flex max-w-[760px] items-end gap-2 rounded-[26px] border border-[#A78BDB] bg-white p-2 pl-4 shadow-sm focus-within:border-[#7250B5] sm:gap-3 sm:pl-5">
              <textarea
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
                rows={1}
                placeholder="Share what’s on your mind..."
                aria-label="Your response"
                className="max-h-32 min-h-12 flex-1 resize-none border-0 bg-transparent py-3 font-[family-name:var(--font-manrope)] text-sm text-[#29213A] outline-none"
              />
              <button
                type="button"
                onClick={() => void startRecording()}
                disabled={busy}
                aria-label={recordingState === "ready" ? "Record another response" : "Record a spoken response"}
                title="Record a spoken response"
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#7250B5] text-white transition hover:bg-[#49336D] disabled:cursor-not-allowed disabled:opacity-50"
              >
                <MicrophoneIcon />
              </button>
              <button
                type="submit"
                disabled={!draft.trim() || busy}
                className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#49336D] text-xl text-white transition hover:bg-[#7250B5] disabled:cursor-not-allowed disabled:opacity-45"
                aria-label="Send message"
              >
                ↑
              </button>
            </div>
            <p className="mt-3 text-center text-xs text-[#625A68]">
              What you share is private. Voice recordings are sent for transcription and then discarded.
            </p>
          </form>
        </section>
      </div>
    </main>
  );
}

function MicrophoneIcon() {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <rect x="9" y="3" width="6" height="12" rx="3" stroke="currentColor" strokeWidth="1.8" />
      <path d="M5.5 11.5a6.5 6.5 0 0 0 13 0M12 18v3m-4 0h8" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
    </svg>
  );
}
