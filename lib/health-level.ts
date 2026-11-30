import type { Check, Level } from "./sources/types";

const RANK: Record<Level, number> = { idle: 0, good: 1, warning: 2, critical: 3 };

/** A project's overall state is its worst signal; checks with no signal are ignored. */
export function overallLevel(checks: Check[]): Level {
  const active = checks.filter((c) => c.level !== "idle");
  if (active.length === 0) return "idle";
  return active.reduce((worst, c) => (RANK[c.level] > RANK[worst] ? c.level : worst), "good" as Level);
}
