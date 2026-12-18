export type LearningResource = {
  name: string;
  url: string;
  note: string;
};

export type Possibility = {
  id: string;
  title: string;
  domain: string;
  summary: string;
  why_explore: string;
  evidence: string;
  entry: string;
  skills: string[];
  time_shape: string;
  money: string;
  risks: string;
  fit_notes: string;
  first_steps: string[];
  project: string;
  resources: LearningResource[];
  hypothesis: boolean;
};

export type Possibilities = {
  disclaimer: string;
  context_note: string;
  possibilities: Possibility[];
};

export type Comparison = {
  title: string;
  summary: string;
  columns: string[];
  rows: { label: string; cells: string[] }[];
  disclaimer: string;
};

export type Pathway = {
  possibility_id: string;
  title: string;
  overview: string;
  milestones: { horizon: string; title: string; detail: string }[];
  skills: string[];
  project: string;
  resources: LearningResource[];
  checkpoint: string;
  disclaimer: string;
};

export type GuidanceState = {
  possibilities: Possibilities | null;
  comparison: Comparison | null;
  pathway: Pathway | null;
  profile_note: string;
};

export type MentorMode = {
  status: string;
  mentor: "local" | "openai";
  speech_batch: boolean;
  speech_realtime: boolean;
};
