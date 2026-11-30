import type { ProjectConfig } from "@/projects.config";
import { type Check, failed, fetchJson, noToken, notConfigured } from "./types";

/** Unresolved issues seen in the last 24 hours. */
export async function checkSentry(p: ProjectConfig): Promise<Check & { count?: number }> {
  if (!p.sentryProject) return notConfigured("Sentry project");
  const token = process.env.SENTRY_TOKEN;
  if (!token) return noToken("SENTRY_TOKEN");
  const org = process.env.SENTRY_ORG || "tom-gehling-apps";
  const base = (process.env.SENTRY_BASE_URL || "https://sentry.io").replace(/\/$/, "");
  const qs = new URLSearchParams({ query: "is:unresolved", statsPeriod: "24h", limit: "100" });
  try {
    const { data, res } = await fetchJson<unknown[]>(
      `${base}/api/0/projects/${org}/${p.sentryProject}/issues/?${qs}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const hits = Number(res.headers.get("x-hits"));
    const count = Number.isFinite(hits) && hits > 0 ? hits : data.length;
    const href = `https://${org}.sentry.io/issues/?project=&query=is%3Aunresolved&statsPeriod=24h`;
    return {
      level: count === 0 ? "good" : count >= 10 ? "critical" : "warning",
      label: count === 0 ? "None" : `${count} open`,
      detail: `${count} unresolved issue${count === 1 ? "" : "s"} in the last 24 hours`,
      href,
      count,
    };
  } catch (err) {
    return failed("Sentry", err);
  }
}
