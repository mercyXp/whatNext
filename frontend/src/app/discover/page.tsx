"use client";

import { FormEvent, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { CommitStrategy, useScribe } from "@elevenlabs/react";
import { BrandLogo } from "@/components/ui/brand-logo";
import {
  getDiscoverySession,
  sendDiscoveryMessage,
  startDiscovery,
} from "@/lib/api";
import type { DiscoveryCard, DiscoverySession } from "@/types/discovery";

type RecordingState =
  | "idle"
  | "requesting"
  | "recording"
  | "processing"
  | "ready"
  | "failed"
  | "cancelled";

const API_URL = process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8000";
const WAVE_BARS = Array.from({ length: 22 }, (_, index) => index);
const SESSION_STORAGE_KEY = "whatnext-discovery-session";

type LoadedSession = {
  session: DiscoverySession;
  token: string;
};

function formatTime(seconds: number) {
  const minutes = Math.floor(seconds / 60).toString().padStart(2, "0");
  return `${minutes}:${(seconds % 60).toString().padStart(2, "0")}`;
}

export default function DiscoverPage() {
  const [discovery, setDiscovery] = useState<DiscoverySession | null>(null);
  const [sessionToken, setSessionToken] = useState("");
  const [sessionError, setSessionError] = useState("");
  const [sessionAttempt, setSessionAttempt] = useState(0);
  const [loadingSession, setLoadingSession] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [archiving, setArchiving] = useState(false);
  const [archivingCard, setArchivingCard] = useState<DiscoveryCard | null>(null);
  const [submitError, setSubmitError] = useState("");
  const [archiveOpen, setArchiveOpen] = useState(false);
  const [selectedCard, setSelectedCard] = useState<DiscoveryCard | null>(null);
  const [exitDirection, setExitDirection] = useState<"left" | "right" | "up">("left");
  const [draft, setDraft] = useState("");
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
  const submissionLockRef = useRef(false);
  const archiveTimerRef = useRef<number | null>(null);
  const loadPromiseRef = useRef<Promise<LoadedSession> | null>(null);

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
    let cancelled = false;
    if (!loadPromiseRef.current) {
      loadPromiseRef.current = (async () => {
        const stored = localStorage.getItem(SESSION_STORAGE_KEY);
        if (stored) {
          const parsed: unknown = JSON.parse(stored);
          if (
            !parsed ||
            typeof parsed !== "object" ||
            !("sessionId" in parsed) ||
            typeof parsed.sessionId !== "string" ||
            !("sessionToken" in parsed) ||
            typeof parsed.sessionToken !== "string"
          ) {
            throw new Error("The saved discovery-session details are invalid.");
          }
          const restored = await getDiscoverySession(parsed.sessionId, parsed.sessionToken);
          return { session: restored, token: parsed.sessionToken };
        }

        const created = await startDiscovery();
        const storedSession = { sessionId: created.session_id, sessionToken: created.session_token };
        localStorage.setItem(SESSION_STORAGE_KEY, JSON.stringify(storedSession));
        return { session: created, token: created.session_token };
      })();
    }

    void loadPromiseRef.current.then(({ session, token }) => {
      if (cancelled) return;
      setDiscovery(session);
      setSessionToken(token);
    }).catch((error: unknown) => {
      if (cancelled) return;
      setSessionError(error instanceof Error ? error.message : "The discovery session could not be loaded.");
    }).finally(() => {
      if (!cancelled) setLoadingSession(false);
    });

    return () => {
      cancelled = true;
      if (archiveTimerRef.current !== null) window.clearTimeout(archiveTimerRef.current);
    };
  }, [sessionAttempt]);

  useEffect(() => {
    if (!archiveOpen) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === "Escape") setArchiveOpen(false);
    };
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [archiveOpen]);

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

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const activeCard = discovery?.active_card;
    const responseText = draft.trim();
    if (
      !activeCard ||
      !discovery ||
      !sessionToken ||
      !responseText ||
      busy ||
      submissionLockRef.current
    ) return;

    submissionLockRef.current = true;
    setSubmitting(true);
    setSubmitError("");
    try {
      const result = await sendDiscoveryMessage(
        discovery.session_id,
        sessionToken,
        activeCard.question_id,
        responseText,
      );
      setDraft("");
      setVoiceError("");
      audioBlobRef.current = null;
      setCanRetryTranscription(false);
      setRecordingState("idle");
      setExitDirection(
        result.completed_card.sequence_number % 3 === 1
          ? "left"
          : result.completed_card.sequence_number % 3 === 2
            ? "right"
            : "up",
      );
      setDiscovery((current) => current && ({
        ...current,
        completed_cards: [...current.completed_cards, result.completed_card],
      }));
      setArchivingCard(result.completed_card);
      setArchiving(true);
      archiveTimerRef.current = window.setTimeout(() => {
        setDiscovery((current) => current && ({
          ...current,
          active_card: result.active_card,
        }));
        setArchivingCard(null);
        setArchiving(false);
        archiveTimerRef.current = null;
      }, 420);
    } catch (error) {
      setSubmitError(
        error instanceof Error ? error.message : "Your reflection could not be saved. Please retry.",
      );
    } finally {
      submissionLockRef.current = false;
      setSubmitting(false);
    }
  }

  function startNewArchive() {
    localStorage.removeItem(SESSION_STORAGE_KEY);
    loadPromiseRef.current = null;
    setLoadingSession(true);
    setSessionError("");
    setDiscovery(null);
    setSessionToken("");
    setDraft("");
    setArchivingCard(null);
    setArchiving(false);
    setSessionAttempt((attempt) => attempt + 1);
  }

  function retrySessionLoad() {
    loadPromiseRef.current = null;
    setLoadingSession(true);
    setSessionError("");
    setSessionAttempt((attempt) => attempt + 1);
  }

  function openArchive(card?: DiscoveryCard) {
    setSelectedCard(card ?? completedCards[0] ?? null);
    setArchiveOpen(true);
  }

  const voiceBusy = ["requesting", "recording", "processing"].includes(recordingState);
  const busy = voiceBusy || submitting || archiving || loadingSession;
  const showVoiceStatus = recordingState !== "idle";
  const activeCard = discovery?.active_card ?? null;
  const displayedCard = archivingCard ?? activeCard;
  const completedCards = discovery?.completed_cards ?? [];

  return (
    <main className="discovery-page">
      <nav className="discovery-nav">
        <BrandLogo />
        <span className="discovery-nav-label">A private space to explore what comes next</span>
        <button
          type="button"
          className="archive-mobile-trigger"
          onClick={() => openArchive()}
          disabled={!completedCards.length}
          aria-label={`Open Discovery Archive, ${completedCards.length} completed reflections`}
        >
          <ArchiveIcon />
          <span>{completedCards.length}</span>
        </button>
      </nav>

      {loadingSession && (
        <div className="discovery-state" role="status">
          <span className="discovery-loader" aria-hidden="true" />
          <p>Opening your Discovery Archive…</p>
        </div>
      )}

      {sessionError && (
        <section className="discovery-state discovery-state-error" role="alert">
          <p className="discovery-eyebrow">A moment, please</p>
          <h1>We couldn’t open your archive.</h1>
          <p>{sessionError}</p>
          <div className="discovery-state-actions">
            <button type="button" onClick={retrySessionLoad}>Try again</button>
            <button type="button" className="discovery-secondary-button" onClick={startNewArchive}>
              Start a new archive
            </button>
          </div>
        </section>
      )}

      {discovery && activeCard && (
        <div className="discovery-content">
          <header className="discovery-heading">
            <p className="discovery-eyebrow">A little more of your story</p>
            <h1>The Discovery Archive</h1>
            <p>One thoughtful question at a time. Your reflections stay together as your story unfolds.</p>
          </header>

          <div className="discovery-workspace">
            <section className="active-card-stage" aria-labelledby="active-question">
              <div className="active-card-caption">
                <span>YOUR CURRENT REFLECTION</span>
                <span>{String(activeCard.sequence_number).padStart(2, "0")}</span>
              </div>
              <div
                key={displayedCard?.question_id}
                className={`reflection-card${archiving ? " reflection-card-archiving" : ""}`}
                data-swipe={exitDirection}
                style={{
                  "--card-exit-x": exitDirection === "left" ? "-18vw" : "18vw",
                  "--card-exit-y": exitDirection === "up" ? "-18vh" : "0",
                } as CSSProperties}
              >
                <div className="reflection-card-edge" aria-hidden="true" />
                <div className="reflection-card-content">
                  <div className="reflection-card-topline">
                    <span className="reflection-sequence">REFLECTION {String(displayedCard?.sequence_number ?? activeCard.sequence_number).padStart(2, "0")}</span>
                    <span className="mentor-signature"><span>WN</span> AI MENTOR</span>
                  </div>
                  <div className="reflection-mentor-mark" aria-hidden="true">WN</div>
                  {displayedCard?.lead_in && <p className="reflection-lead-in">{displayedCard.lead_in}</p>}
                  <h2
                    id="active-question"
                    className="reflection-question mentor-handwriting"
                    aria-live="polite"
                    aria-atomic="true"
                  >
                    {displayedCard?.question ?? activeCard.question}
                  </h2>
                  <span className="reflection-lime-rule" aria-hidden="true" />

                  {archiving ? (
                    <div className="reflection-saved-answer" aria-live="polite">
                      <span>Your reflection</span>
                      <p className="user-message">{displayedCard?.answer}</p>
                      {displayedCard?.mentor_response && <p className="reflection-response-note">{displayedCard.mentor_response}</p>}
                      <span className="reflection-sealed"><span aria-hidden="true">✓</span> Added to your archive</span>
                    </div>
                  ) : (
                    <form onSubmit={submit} className="reflection-form">
                      <label htmlFor="reflection-answer">Your response</label>
                      <div className="reflection-input-wrap">
                        <textarea
                          id="reflection-answer"
                          value={draft}
                          onChange={(event) => setDraft(event.target.value)}
                          onKeyDown={(event) => {
                            if (
                              event.key === "Enter" &&
                              !event.shiftKey &&
                              !event.nativeEvent.isComposing
                            ) {
                              event.preventDefault();
                              event.currentTarget.form?.requestSubmit();
                            }
                          }}
                          rows={4}
                          maxLength={4000}
                          disabled={submitting || archiving || loadingSession}
                          placeholder="Take your time. There’s no right answer…"
                          aria-label="Your reflection"
                        />
                        <div className="reflection-input-tools">
                          <span>Enter to save · Shift + Enter for a new line</span>
                          <button
                            type="button"
                            onClick={() => void startRecording()}
                            disabled={busy}
                            aria-label={recordingState === "ready" ? "Record another response" : "Record a spoken response"}
                            title="Record a spoken response"
                          >
                            <MicrophoneIcon />
                          </button>
                        </div>
                      </div>

                      {showVoiceStatus && (
                        <div className="reflection-voice-status" aria-live="polite">
                          <div className="reflection-voice-copy">
                            {recordingState === "recording" && <span className="recording-dot" aria-hidden="true" />}
                            <div>
                              <p>
                                {recordingState === "requesting" && "Waiting for microphone permission…"}
                                {recordingState === "recording" && `Listening · ${formatTime(recordingSeconds)}`}
                                {recordingState === "processing" && "Transcribing your recording…"}
                                {recordingState === "ready" && "Transcript ready — review it above."}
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
                              {recordingState === "failed" && voiceError && <small>{voiceError}</small>}
                            </div>
                          </div>
                          <div className="reflection-voice-actions">
                            {(recordingState === "requesting" || recordingState === "recording" || recordingState === "processing") && (
                              <button type="button" className="voice-text-button" onClick={cancelVoiceInput}>Cancel</button>
                            )}
                            {recordingState === "recording" && (
                              <button type="button" className="voice-stop-button" onClick={stopRecording}>Stop</button>
                            )}
                            {recordingState === "failed" && canRetryTranscription && (
                              <button type="button" className="voice-text-button" onClick={retryTranscription}>Retry</button>
                            )}
                            {(recordingState === "ready" || recordingState === "failed" || recordingState === "cancelled") && (
                              <button type="button" className="voice-text-button" onClick={discardRecording}>
                                {recordingState === "ready" ? "Discard" : "Dismiss"}
                              </button>
                            )}
                          </div>
                        </div>
                      )}

                      {submitError && <p className="reflection-error" role="alert">{submitError}</p>}
                      <div className="reflection-submit-row">
                        <span>Your answer is saved with this question.</span>
                        <button type="submit" disabled={!draft.trim() || busy}>
                          {submitting ? "Saving…" : "Save reflection"} <span aria-hidden="true">↗</span>
                        </button>
                      </div>
                    </form>
                  )}
                  <p className="reflection-privacy">Your reflections are saved to this private session and sent to OpenAI for follow-up questions. Voice recordings are discarded after transcription.</p>
                </div>
              </div>
            </section>

            <aside className="archive-box" aria-labelledby="archive-box-heading">
              <div className="archive-box-lip" aria-hidden="true" />
              <div className="archive-box-content">
                <p className="discovery-eyebrow">Collected along the way</p>
                <div className="archive-box-title-row">
                  <h2 id="archive-box-heading">Your discoveries</h2>
                  <span className="archive-count">{String(completedCards.length).padStart(2, "0")}</span>
                </div>
                {completedCards.length ? (
                  <>
                    <div className="archive-card-stack">
                      {completedCards.slice(-3).map((card) => (
                        <button
                          type="button"
                          key={card.id}
                          className="archive-preview-card"
                          onClick={() => openArchive(card)}
                          aria-label={`Read reflection ${card.sequence_number}: ${card.question}`}
                        >
                          <span>{String(card.sequence_number).padStart(2, "0")} / REFLECTION</span>
                          <strong>{card.question}</strong>
                          <small>{card.answer}</small>
                        </button>
                      ))}
                    </div>
                    <button type="button" className="archive-open-button" onClick={() => openArchive()}>
                      Open the archive <span aria-hidden="true">↗</span>
                    </button>
                  </>
                ) : (
                  <div className="archive-empty-state">
                    <span className="archive-empty-mark" aria-hidden="true">✳</span>
                    <h3>A space for what you discover.</h3>
                    <p>Your completed reflections will gather here, question and answer together.</p>
                  </div>
                )}
              </div>
            </aside>
          </div>

          <p className="discovery-footnote">A gentle conversation, at your pace. Your anonymous archive is available for 7 days.</p>
        </div>
      )}

      {archiveOpen && (
        <div
          className="archive-modal-backdrop"
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) setArchiveOpen(false);
          }}
        >
          <section className="archive-modal" role="dialog" aria-modal="true" aria-labelledby="archive-modal-title">
            <header className="archive-modal-header">
              <div>
                <p className="discovery-eyebrow">Your journey, in your words</p>
                <h2 id="archive-modal-title">Discovery Archive <span>{completedCards.length}</span></h2>
              </div>
              <button type="button" onClick={() => setArchiveOpen(false)} aria-label="Close archive">×</button>
            </header>
            {completedCards.length ? (
              <div className="archive-modal-body">
                <nav className="archive-modal-list" aria-label="Completed reflections">
                  {completedCards.map((card) => (
                    <button
                      type="button"
                      key={card.id}
                      className={selectedCard?.id === card.id ? "archive-modal-list-item is-selected" : "archive-modal-list-item"}
                      onClick={() => setSelectedCard(card)}
                      aria-pressed={selectedCard?.id === card.id}
                    >
                      <span>{String(card.sequence_number).padStart(2, "0")}</span>
                      <strong>{card.question}</strong>
                    </button>
                  ))}
                </nav>
                {selectedCard && (
                  <article className="archive-detail-card">
                    <p className="discovery-eyebrow">Reflection {String(selectedCard.sequence_number).padStart(2, "0")}</p>
                    <h3 className="mentor-handwriting">{selectedCard.question}</h3>
                    <span className="reflection-lime-rule" aria-hidden="true" />
                    <p className="archive-detail-answer">{selectedCard.answer}</p>
                    {selectedCard.completed_at && (
                      <time dateTime={selectedCard.completed_at}>
                        {new Intl.DateTimeFormat(undefined, { dateStyle: "long", timeStyle: "short" }).format(new Date(selectedCard.completed_at))}
                      </time>
                    )}
                  </article>
                )}
              </div>
            ) : (
              <div className="archive-empty-state archive-modal-empty">
                <span className="archive-empty-mark" aria-hidden="true">✳</span>
                <h3>Your archive is just beginning.</h3>
                <p>Save your first reflection and it will be waiting here whenever you return.</p>
              </div>
            )}
          </section>
        </div>
      )}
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

function ArchiveIcon() {
  return (
    <svg width="17" height="17" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M4 7.5h16v12H4zM3 4h18v3.5H3zM9 11.5h6" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}
