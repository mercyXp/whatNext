"use client";

import Link from "next/link";
import { FormEvent, useEffect, useState } from "react";
import { GuidancePanel } from "@/components/discovery/guidance-panel";
import { BrandLogo } from "@/components/ui/brand-logo";
import { fetchGuidance, getDiscoverySession, saveProfileNote } from "@/lib/api";
import type { DiscoveryCard } from "@/types/discovery";

const SESSION_STORAGE_KEY = "whatnext-discovery-session";

type StoredSession = { sessionId: string; sessionToken: string };

export default function DashboardPage() {
  const [stored, setStored] = useState<StoredSession | null>(null);
  const [cards, setCards] = useState<DiscoveryCard[]>([]);
  const [note, setNote] = useState("");
  const [savedNote, setSavedNote] = useState("");
  const [status, setStatus] = useState<"loading" | "empty" | "ready" | "error">("loading");
  const [message, setMessage] = useState("");
  const [ready, setReady] = useState(false);
  const [greeting, setGreeting] = useState("Welcome");

  useEffect(() => {
    const frame = window.requestAnimationFrame(() => {
      const hour = new Date().getHours();
      setGreeting(hour < 12 ? "Good morning" : hour < 17 ? "Good afternoon" : "Good evening");
      const raw = localStorage.getItem(SESSION_STORAGE_KEY);
      if (!raw) {
        setStatus("empty");
        return;
      }
      let parsed: StoredSession;
      try {
        const value: unknown = JSON.parse(raw);
        if (
          !value ||
          typeof value !== "object" ||
          !("sessionId" in value) ||
          typeof value.sessionId !== "string" ||
          !("sessionToken" in value) ||
          typeof value.sessionToken !== "string"
        ) {
          throw new Error("invalid");
        }
        parsed = { sessionId: value.sessionId, sessionToken: value.sessionToken };
      } catch {
        setStatus("empty");
        return;
      }
      setStored(parsed);
      void Promise.all([
        getDiscoverySession(parsed.sessionId, parsed.sessionToken),
        fetchGuidance(parsed.sessionId, parsed.sessionToken),
      ]).then(([session, guidance]) => {
        const completed = session.completed_cards;
        setCards(completed);
        setReady(completed.some((card) => card.ready_for_recommendations) || session.active_card.ready_for_recommendations);
        setNote(guidance.profile_note);
        setSavedNote(guidance.profile_note);
        setStatus("ready");
      }).catch((error: unknown) => {
        setMessage(error instanceof Error ? error.message : "The workspace could not be loaded.");
        setStatus("error");
      });
    });
    return () => window.cancelAnimationFrame(frame);
  }, []);

  async function saveNote(event: FormEvent) {
    event.preventDefault();
    if (!stored) return;
    setMessage("");
    try {
      const result = await saveProfileNote(stored.sessionId, stored.sessionToken, note);
      setSavedNote(result.note);
      setMessage("Saved. The mentor will treat this as your correction.");
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The correction could not be saved.");
    }
  }

  const insights = cards.flatMap((card) => card.identified_insights).filter((item) => !item.startsWith("Relevance:"));

  return (
    <main className="min-h-screen bg-[#F7F3EC] text-[#292333]">
      <nav className="flex h-[76px] items-center justify-between border-b border-[#292333]/10 px-5 lg:px-8">
        <BrandLogo />
        <Link href="/discover" className="text-sm font-extrabold text-[#7250B5]">Back to the conversation</Link>
      </nav>
      <div className="mx-auto max-w-[1100px] px-5 py-10 lg:px-8">
        <p className="text-xs font-extrabold uppercase tracking-[0.2em] text-[#7250B5]">{greeting}</p>
        <h1 className="display mt-3 max-w-[720px] text-4xl leading-tight lg:text-5xl">Where would you like to go next?</h1>
        <p className="mt-4 max-w-[640px] leading-7 text-[#625A68]">
          This workspace keeps the picture from your discovery conversation: what you actually said, what is still a hypothesis, and the pathway you choose to test.
        </p>

        {status === "loading" && <p className="mt-10 text-sm font-bold text-[#625A68]">Opening your workspace…</p>}
        {status === "empty" && (
          <section className="mt-10 rounded-[28px] bg-[#E9DFF7] p-8">
            <h2 className="text-2xl font-extrabold">No conversation yet</h2>
            <p className="mt-3 max-w-[520px] leading-7 text-[#49336D]">Start a discovery conversation. You can type or speak, and you do not need an account.</p>
            <Link href="/discover" className="button-primary mt-6">Begin discovery</Link>
          </section>
        )}
        {status === "error" && (
          <section className="mt-10 rounded-[28px] bg-[#FFF1EA] p-8" role="alert">
            <h2 className="text-2xl font-extrabold">The workspace could not open</h2>
            <p className="mt-3 leading-7">{message}</p>
            <Link href="/discover" className="button-primary mt-6">Return to discovery</Link>
          </section>
        )}

        {status === "ready" && stored && (
          <div className="mt-10 space-y-8">
            <section className="grid gap-5 md:grid-cols-[1.3fr_.7fr]">
              <Link href="/discover" className="rounded-[28px] bg-[#49336D] p-8 text-white">
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#E9DFF7]">Continue discovery</p>
                <h2 className="mt-6 max-w-md text-3xl font-extrabold leading-tight">The next question is already waiting.</h2>
                <span className="mt-8 inline-flex rounded-full bg-[#7250B5] px-5 py-3 text-sm font-extrabold">Talk to your mentor</span>
              </Link>
              <aside className="rounded-[28px] bg-[#E9DFF7] p-8">
                <p className="text-xs font-extrabold uppercase tracking-widest text-[#625A68]">Reflections saved</p>
                <div className="mt-6 text-5xl font-black">{String(cards.length).padStart(2, "0")}</div>
                <p className="mt-2 text-sm text-[#625A68]">{ready ? "Ready to compare directions" : "Still gathering context"}</p>
              </aside>
            </section>

            <section className="rounded-[28px] border border-[#292333]/10 bg-white p-6 sm:p-8">
              <p className="text-xs font-extrabold uppercase tracking-[0.16em] text-[#7250B5]">Your picture so far</p>
              <h2 className="mt-2 text-2xl font-extrabold">What you said, kept separate from guesses</h2>
              {insights.length ? (
                <ul className="mt-5 space-y-3">
                  {insights.slice(0, 8).map((insight) => (
                    <li key={insight} className="rounded-2xl bg-[#F7F3EC] px-4 py-3 text-sm leading-6">{insight}</li>
                  ))}
                </ul>
              ) : (
                <p className="mt-4 text-sm leading-6 text-[#625A68]">Insights appear after you answer a reflection. Nothing here is a label you have to keep.</p>
              )}
              <form onSubmit={saveNote} className="mt-6">
                <label htmlFor="profile-note" className="text-sm font-extrabold">Correct anything that does not fit</label>
                <textarea
                  id="profile-note"
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  maxLength={2000}
                  rows={3}
                  placeholder="For example: I do not want to leave my current job. I only want a side experiment."
                  className="mt-2 w-full rounded-2xl border border-[#292333]/15 bg-[#F7F3EC] px-4 py-3 text-sm leading-6"
                />
                <div className="mt-3 flex flex-wrap items-center gap-3">
                  <button type="submit" className="rounded-full bg-[#7250B5] px-5 py-3 text-sm font-extrabold text-white" disabled={note === savedNote}>
                    Save correction
                  </button>
                  {message && <p className="text-sm text-[#625A68]">{message}</p>}
                </div>
              </form>
            </section>

            <GuidancePanel
              sessionId={stored.sessionId}
              sessionToken={stored.sessionToken}
              completedCount={cards.length}
              ready={ready}
            />
          </div>
        )}
      </div>
    </main>
  );
}
