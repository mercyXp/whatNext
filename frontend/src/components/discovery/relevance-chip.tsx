type RelevanceChipProps = {
  category: string | null;
  reason: string | null;
};

const LABELS: Record<string, string> = {
  A: "Exploring a decision",
  B: "Practical help, on your path",
  C: "A short detour",
  safety: "Support first",
};

export function RelevanceChip({ category, reason }: RelevanceChipProps) {
  if (!category) return null;
  const label = reason?.startsWith("Opening") ? "Welcome" : LABELS[category] ?? "In conversation";
  return (
    <p className={`relevance-chip relevance-${category}`}>
      <strong>{label}</strong>
      {reason ? <span>{reason}</span> : null}
    </p>
  );
}
