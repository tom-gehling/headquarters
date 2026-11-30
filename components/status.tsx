import type { Check, Level } from "@/lib/sources/types";

const ICON: Record<Level, string> = { good: "✓", warning: "!", critical: "✕", idle: "–" };
const COLOR: Record<Level, string> = {
  good: "bg-good text-white",
  warning: "bg-warning text-[#0b0b0b]",
  critical: "bg-critical text-white",
  idle: "bg-line text-muted",
};
export const LEVEL_WORD: Record<Level, string> = {
  good: "Healthy",
  warning: "Needs a look",
  critical: "Problem",
  idle: "No signal",
};

export function StatusIcon({ level, size = "sm" }: { level: Level; size?: "sm" | "md" }) {
  const dims = size === "md" ? "size-5 text-[11px]" : "size-4 text-[10px]";
  return (
    <span
      aria-hidden
      className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold leading-none ${dims} ${COLOR[level]}`}
    >
      {ICON[level]}
    </span>
  );
}

/** Status is always icon + words, never colour alone. */
export function CheckCell({ check }: { check: Check }) {
  const content = (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <StatusIcon level={check.level} />
      <span className={check.level === "idle" ? "text-muted" : "text-ink"}>{check.label}</span>
      <span className="sr-only">({LEVEL_WORD[check.level]})</span>
    </span>
  );
  return (
    <span title={check.detail ?? check.label}>
      {check.href ? (
        <a
          href={check.href}
          target="_blank"
          rel="noreferrer"
          className="rounded hover:underline focus-visible:outline-2 focus-visible:outline-accent"
        >
          {content}
        </a>
      ) : (
        content
      )}
    </span>
  );
}
