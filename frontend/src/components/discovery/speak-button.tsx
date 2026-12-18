"use client";

import { useEffect, useState } from "react";
import { speakMessage, stopSpeaking, subscribeSpeech } from "@/lib/speech";

type SpeakButtonProps = {
  id: string;
  text: string;
  label?: string;
};

export function SpeakButton({ id, text, label = "Play aloud" }: SpeakButtonProps) {
  const [activeId, setActiveId] = useState<string | null>(null);
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);

  useEffect(() => {
    return subscribeSpeech((speakingId, issue, issueId) => {
      setActiveId(speakingId);
      setProblem(issue && issueId ? { id: issueId, text: issue } : null);
    });
  }, []);

  const playing = activeId === id;
  const message = problem?.id === id ? problem.text : null;

  return (
    <span className="speak-control">
      <button
        type="button"
        className={`speak-button${playing ? " speak-button-active" : ""}`}
        aria-pressed={playing}
        aria-label={playing ? "Stop speaking" : label}
        onClick={() => {
          if (playing) stopSpeaking();
          else speakMessage(id, text);
        }}
      >
        {playing ? "Stop" : "Play"}
      </button>
      {message && <span className="speak-problem" role="status">{message}</span>}
    </span>
  );
}
