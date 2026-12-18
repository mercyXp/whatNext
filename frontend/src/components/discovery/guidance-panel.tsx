"use client";

import { useEffect, useState } from "react";
import {
  comparePossibilities,
  createPathway,
  createPossibilities,
  fetchGuidance,
} from "@/lib/api";
import type { Comparison, Pathway, Possibilities } from "@/types/guidance";
import { SpeakButton } from "@/components/discovery/speak-button";

type GuidancePanelProps = {
  sessionId: string;
  sessionToken: string;
  completedCount: number;
  ready: boolean;
};

export function GuidancePanel({ sessionId, sessionToken, completedCount, ready }: GuidancePanelProps) {
  const [possibilities, setPossibilities] = useState<Possibilities | null>(null);
  const [comparison, setComparison] = useState<Comparison | null>(null);
  const [pathway, setPathway] = useState<Pathway | null>(null);
  const [selected, setSelected] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    let cancelled = false;
    void fetchGuidance(sessionId, sessionToken)
      .then((state) => {
        if (cancelled) return;
        setPossibilities(state.possibilities);
        setComparison(state.comparison);
        setPathway(state.pathway);
      })
      .catch(() => {
        if (!cancelled) setError("");
      });
    return () => {
      cancelled = true;
    };
  }, [sessionId, sessionToken]);

  async function run(action: () => Promise<void>) {
    setLoading(true);
    setError("");
    try {
      await action();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That step could not be saved.");
    } finally {
      setLoading(false);
    }
  }

  function toggleSelected(id: string) {
    setSelected((current) => {
      if (current.includes(id)) return current.filter((item) => item !== id);
      if (current.length >= 3) return current;
      return [...current, id];
    });
  }

  const step = pathway ? 3 : comparison ? 2 : possibilities ? 1 : 0;

  return (
    <section className="pillar-board" aria-labelledby="pillar-heading">
      <header className="pillar-board-header">
        <p className="discovery-eyebrow">Three questions</p>
        <h2 id="pillar-heading">What is possible, what fits, and what comes next</h2>
        <p>
          Directions are hypotheses from your words. They are not vacancies, scholarships, or salaries.
          {ready ? " There is enough to look at a few options." : " One honest answer is enough to start. More answers make the fit sharper."}
        </p>
      </header>
      <ol className="pillar-steps" aria-label="Progress through the three questions">
        {["What is possible?", "What makes sense for me?", "What comes next?"].map((title, index) => (
          <li key={title} className={step > index ? "is-done" : step === index ? "is-current" : ""}>
            <span>0{index + 1}</span>
            {title}
          </li>
        ))}
      </ol>

      {!possibilities && (
        <div className="pillar-actions">
          <button
            type="button"
            disabled={loading || completedCount < 1}
            onClick={() => void run(async () => setPossibilities(await createPossibilities(sessionId, sessionToken)))}
          >
            {loading ? "Looking…" : "See what is possible"}
          </button>
          {completedCount < 1 && <p>Answer the first reflection and I’ll have something real to work from.</p>}
        </div>
      )}

      {possibilities && (
        <>
          <p className="pillar-context">{possibilities.context_note}</p>
          <div className="possibility-grid">
            {possibilities.possibilities.map((item) => (
              <article key={item.id} className="possibility-card">
                <div className="possibility-card-top">
                  <p>{item.domain}</p>
                  <SpeakButton
                    id={`possibility-${item.id}`}
                    text={`${item.title}. ${item.summary} ${item.evidence} A first step: ${item.first_steps[0] ?? ""}`}
                    label={`Play ${item.title}`}
                  />
                </div>
                <h3>{item.title}</h3>
                <p>{item.summary}</p>
                <p className="possibility-evidence">{item.evidence}</p>
                <dl>
                  <div><dt>Entry</dt><dd>{item.entry}</dd></div>
                  <div><dt>Time</dt><dd>{item.time_shape}</dd></div>
                  <div><dt>Money</dt><dd>{item.money}</dd></div>
                  <div><dt>Risk</dt><dd>{item.risks}</dd></div>
                </dl>
                <p className="possibility-fit">{item.fit_notes}</p>
                <div className="possibility-card-actions">
                  <label>
                    <input
                      type="checkbox"
                      checked={selected.includes(item.id)}
                      onChange={() => toggleSelected(item.id)}
                    />
                    Compare
                  </label>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => void run(async () => setPathway(await createPathway(sessionId, sessionToken, item.id)))}
                  >
                    Build this pathway
                  </button>
                </div>
              </article>
            ))}
          </div>
          <div className="pillar-actions">
            <button
              type="button"
              disabled={loading || selected.length < 2}
              onClick={() => void run(async () => setComparison(await comparePossibilities(sessionId, sessionToken, selected)))}
            >
              Compare {selected.length || ""} selected
            </button>
            <button
              type="button"
              className="discovery-secondary-button"
              disabled={loading}
              onClick={() => void run(async () => {
                setSelected([]);
                setPossibilities(await createPossibilities(sessionId, sessionToken));
              })}
            >
              Refresh from the conversation
            </button>
          </div>
        </>
      )}

      {comparison && (
        <div className="comparison-wrap">
          <div className="comparison-heading">
            <h3>{comparison.title}</h3>
            <SpeakButton id="comparison-summary" text={`${comparison.summary} ${comparison.disclaimer}`} label="Play the comparison summary" />
          </div>
          <p>{comparison.summary}</p>
          <div className="comparison-scroll">
            <table>
              <thead>
                <tr>
                  <th scope="col">Trade-off</th>
                  {comparison.columns.map((column) => <th key={column} scope="col">{column}</th>)}
                </tr>
              </thead>
              <tbody>
                {comparison.rows.map((row) => (
                  <tr key={row.label}>
                    <th scope="row">{row.label}</th>
                    {row.cells.map((cell, index) => <td key={`${row.label}-${index}`}>{cell}</td>)}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {pathway && (
        <article className="pathway-card">
          <div className="comparison-heading">
            <div>
              <p className="discovery-eyebrow">What comes next</p>
              <h3>{pathway.title}</h3>
            </div>
            <SpeakButton
              id={`pathway-${pathway.possibility_id}`}
              text={`${pathway.overview} ${pathway.milestones.map((item) => `${item.horizon}. ${item.detail}`).join(" ")} ${pathway.checkpoint}`}
              label="Play this pathway"
            />
          </div>
          <p>{pathway.overview}</p>
          <ol>
            {pathway.milestones.map((milestone) => (
              <li key={milestone.horizon}>
                <span>{milestone.horizon}</span>
                <strong>{milestone.title}</strong>
                <p>{milestone.detail}</p>
              </li>
            ))}
          </ol>
          {pathway.resources.length > 0 && (
            <ul className="resource-list">
              {pathway.resources.map((resource) => (
                <li key={resource.url}>
                  <a href={resource.url} target="_blank" rel="noreferrer">{resource.name}</a>
                  <span>{resource.note}</span>
                </li>
              ))}
            </ul>
          )}
          <p className="pillar-disclaimer">{pathway.disclaimer}</p>
        </article>
      )}

      {possibilities && !pathway && <p className="pillar-disclaimer">{possibilities.disclaimer}</p>}
      {error && <p className="reflection-error" role="alert">{error}</p>}
    </section>
  );
}
