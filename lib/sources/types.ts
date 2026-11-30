/** Every check returns one of these, so a missing token or failing API never breaks the page. */
export type Level = "good" | "warning" | "critical" | "idle";

export type Check = {
  level: Level;
  /** Short text shown in the table, e.g. "200 · 184 ms", "Ready", "2 failing". */
  label: string;
  /** Longer text for the hover title. */
  detail?: string;
  href?: string;
};

export const notConfigured = (what: string): Check => ({
  level: "idle",
  label: "—",
  detail: `${what} not set up for this project`,
});

export const noToken = (envVar: string): Check => ({
  level: "idle",
  label: "No token",
  detail: `Set ${envVar} to enable this check`,
});

export const failed = (source: string, err: unknown): Check => ({
  level: "warning",
  label: "Check failed",
  detail: `${source}: ${err instanceof Error ? err.message : String(err)}`,
});

export async function fetchJson<T>(
  url: string,
  init: RequestInit & { timeoutMs?: number } = {},
): Promise<{ data: T; res: Response }> {
  const { timeoutMs = 8000, ...rest } = init;
  const res = await fetch(url, {
    ...rest,
    signal: AbortSignal.timeout(timeoutMs),
    next: { revalidate: 60 },
  });
  if (!res.ok) {
    const body = await res.text().catch(() => "");
    throw new Error(`HTTP ${res.status}${body ? `: ${body.slice(0, 160)}` : ""}`);
  }
  return { data: (await res.json()) as T, res };
}

export function timeAgo(iso: string | number, now = Date.now()): string {
  const t = typeof iso === "number" ? iso : Date.parse(iso);
  const s = Math.max(0, Math.round((now - t) / 1000));
  if (s < 60) return `${s}s ago`;
  const m = Math.round(s / 60);
  if (m < 60) return `${m}m ago`;
  const h = Math.round(m / 60);
  if (h < 48) return `${h}h ago`;
  return `${Math.round(h / 24)}d ago`;
}
