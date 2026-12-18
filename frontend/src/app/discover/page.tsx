"use client";

import Link from "next/link";
import { FormEvent, useEffect, useRef, useState } from "react";
import type { CSSProperties } from "react";
import { GuidancePanel } from "@/components/discovery/guidance-panel";
import { RelevanceChip } from "@/components/discovery/relevance-chip";
import { SpeakButton } from "@/components/discovery/speak-button";
import { useVoiceSession } from "@/components/discovery/use-voice-session";
import { BrandLogo } from "@/components/ui/brand-logo";
import {
  fetchMentorMode,
  getDiscoverySession,
  sendDiscoveryMessage,
  startDiscovery,
} from "@/lib/api";
import { speakMessage } from "@/lib/speech";
import type { DiscoveryCard, DiscoverySession } from "@/types/discovery";

const WAVE_BARS = Array.from({ length: 22 }, (_, index) => index);
const SESSION_STORAGE_KEY = "whatnext-discovery-session";
const SPEAK_KEY = "whatnext-speak-replies";
const HANDS_FREE_KEY = "whatnext-hands-free";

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
  const [speakReplies, setSpeakReplies] = useState(false);
  const [handsFree, setHandsFree] = useState(false);
  const [mentorMode, setMentorMode] = useState<"local" | "openai" | "">("");
  const submissionLockRef = useRef(false);
  const archiveTimerRef = useRef<number | null>(null);
  const loadPromiseRef = useRef<Promise<LoadedSession> | null>(null);
  const handsFreeSubmitRef = useRef<(text: string) => void>(() => {});
  const continueListeningRef = useRef(false);
  const speakRepliesRef = useRef(false);
  const handsFreeRef = useRef(false);

  const voice = useVoiceSession({
    draft,
    setDraft,
    disabled: submitting || archiving || loadingSession,
    handsFree,
    onHandsFreeUtterance: (text) => handsFreeSubmitRef.current(text),
  });
  const {
    recordingState,
    recordingSeconds,
    waveLevel,
    voiceError,
    canRetryTranscription,
    interim,
    modeLabel,
    listening,
    startRecording,
    stopRecording,
    cancelVoiceInput,
    discardRecording,
    retryTranscription,
    resetVoice,
  } = voice;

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

  const preferencesReadyRef = useRef(false);
  const startRecordingRef = useRef(startRecording);

  useEffect(() => {
    startRecordingRef.current = startRecording;
  }, [startRecording]);

  useEffect(() => {
    speakRepliesRef.current = speakReplies;
    handsFreeRef.current = handsFree;
    if (!preferencesReadyRef.current) return;
    localStorage.setItem(SPEAK_KEY, String(speakReplies));
    localStorage.setItem(HANDS_FREE_KEY, String(handsFree));
  }, [speakReplies, handsFree]);

  useEffect(() => {
    const speak = localStorage.getItem(SPEAK_KEY) === "true";
    const hands = localStorage.getItem(HANDS_FREE_KEY) === "true";
    const frame = window.requestAnimationFrame(() => {
      preferencesReadyRef.current = true;
      if (speak) setSpeakReplies(true);
      if (hands) setHandsFree(true);
    });
    void fetchMentorMode().then((mode) => setMentorMode(mode.mentor)).catch(() => setMentorMode(""));
    return () => window.cancelAnimationFrame(frame);
  }, []);

  const voiceBusy = ["requesting", "recording", "processing"].includes(recordingState);
  const busy = voiceBusy || submitting || archiving || loadingSession;

  const promptId = discovery?.active_card?.question_id ?? "";
  const promptText = discovery?.active_card
    ? [discovery.active_card.lead_in, discovery.active_card.question].filter(Boolean).join(". ")
    : "";

  useEffect(() => {
    if (!promptId || !promptText) return;
    const resumeListening = () => {
      if (continueListeningRef.current && handsFreeRef.current) {
        continueListeningRef.current = false;
        void startRecordingRef.current();
      }
    };
    if (!speakReplies) {
      resumeListening();
      return;
    }
    speakMessage(`prompt-${promptId}`, promptText, resumeListening);
  }, [promptId, promptText, speakReplies]);

  async function submit(event?: FormEvent<HTMLFormElement>, override?: string) {
    event?.preventDefault();
    const activeCard = discovery?.active_card;
    const responseText = (override ?? draft).trim();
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
      resetVoice();
      setDraft("");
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
  };

  useEffect(() => {
    handsFreeSubmitRef.current = (text: string) => {
      continueListeningRef.current = true;
      void submit(undefined, text);
    };
  });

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

  const showVoiceStatus = recordingState !== "idle";
  const activeCard = discovery?.active_card ?? null;
  const displayedCard = archivingCard ?? activeCard;
  const completedCards = discovery?.completed_cards ?? [];

  return (
    <main className="discovery-page">
      <nav className="discovery-nav">
        <BrandLogo />
        <span className="discovery-nav-label">
          A private space to explore what comes next
          {mentorMode === "local" ? " · On-device mentor" : mentorMode === "openai" ? " · Live model" : ""}
        </span>
        <div className="discovery-nav-actions">
          <Link href="/dashboard" className="discovery-workspace-link">Workspace</Link>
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
        </div>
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
                  <div className="prompt-audio">
                    <SpeakButton
                      id={`prompt-${displayedCard?.question_id ?? activeCard.question_id}`}
                      text={[displayedCard?.lead_in, displayedCard?.question ?? activeCard.question].filter(Boolean).join(". ")}
                      label="Play the mentor prompt"
                    />
                  </div>
                  <RelevanceChip category={displayedCard?.relevance_category ?? null} reason={displayedCard?.relevance_reason ?? null} />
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
                            className={listening ? "mic-live" : ""}
                            aria-pressed={listening}
                            onClick={() => {
                              if (listening) stopRecording();
                              else void startRecording();
                            }}
                            disabled={recordingState === "requesting" || recordingState === "processing" || submitting || archiving || loadingSession}
                            aria-label={listening ? "Stop listening" : "Speak your response"}
                            title={listening ? "Stop listening" : "Speak your response"}
                          >
                            <MicrophoneIcon />
                          </button>
                        </div>
                      </div>
                      <div className="voice-toggle-row">
                        <button
                          type="button"
                          role="switch"
                          aria-checked={speakReplies}
                          className={speakReplies ? "voice-toggle is-on" : "voice-toggle"}
                          onClick={() => setSpeakReplies((value) => !value)}
                        >
                          Speak replies
                        </button>
                        <button
                          type="button"
                          role="switch"
                          aria-checked={handsFree}
                          className={handsFree ? "voice-toggle is-on" : "voice-toggle"}
                          onClick={() => setHandsFree((value) => !value)}
                        >
                          Hands-free
                        </button>
                      </div>

                      {showVoiceStatus && (
                        <div className="reflection-voice-status" aria-live="polite">
                          <div className="reflection-voice-copy">
                            {recordingState === "recording" && <span className="recording-dot" aria-hidden="true" />}
                            <div>
                              <p>
                                {recordingState === "requesting" && "Waiting for microphone permission…"}
                                {recordingState === "recording" && `Listening · ${formatTime(recordingSeconds)} · ${modeLabel}`}
                                {recordingState === "processing" && "Transcribing your recording…"}
                                {recordingState === "ready" && "Transcript ready — review it above."}
                                {recordingState === "failed" && (voiceError || "Voice input didn’t work. You can keep typing.")}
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
                              {interim && recordingState !== "failed" && <small>Hearing: {interim}</small>}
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
                  <p className="reflection-privacy">
                    Reflections stay with this anonymous session for 7 days.
                    {mentorMode === "openai"
                      ? " Follow-up wording can use the hosted model configured on the server."
                      : " This session uses the on-device mentor, so no model key is required."}
                    {" "}Browser speech stays in the browser. A fallback recording is uploaded only if the browser cannot listen, and it is not kept.
                  </p>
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

          {sessionToken && (
            <GuidancePanel
              sessionId={discovery.session_id}
              sessionToken={sessionToken}
              completedCount={completedCards.length}
              ready={completedCards.some((card) => card.ready_for_recommendations) || activeCard.ready_for_recommendations}
            />
          )}

          <p className="discovery-footnote">
            A gentle conversation, at your pace. You can type or talk. Your anonymous archive is available for 7 days.
            {" "}
            <button type="button" className="discovery-text-button" onClick={startNewArchive}>Start a new archive</button>
          </p>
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
                    <RelevanceChip category={selectedCard.relevance_category} reason={selectedCard.relevance_reason} />
                    <div className="archive-detail-tools">
                      <h3 className="mentor-handwriting">{selectedCard.question}</h3>
                      <SpeakButton
                        id={`archive-${selectedCard.id}`}
                        text={[selectedCard.question, selectedCard.mentor_response].filter(Boolean).join(". ")}
                        label="Play this reflection"
                      />
                    </div>
                    <span className="reflection-lime-rule" aria-hidden="true" />
                    <p className="archive-detail-answer">{selectedCard.answer}</p>
                    {selectedCard.mentor_response && <p className="reflection-response-note">{selectedCard.mentor_response}</p>}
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
