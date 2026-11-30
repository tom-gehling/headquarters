import type { ProjectConfig } from "@/projects.config";
import { type Check, failed, fetchJson, noToken, notConfigured, timeAgo } from "./types";

type Deployment = { uid: string; url: string; state?: string; readyState?: string; createdAt: number };

export async function checkVercel(p: ProjectConfig): Promise<Check> {
  if (!p.vercelProject) return notConfigured("Vercel project");
  const token = process.env.VERCEL_TOKEN;
  if (!token) return noToken("VERCEL_TOKEN");
  const team = process.env.VERCEL_TEAM_ID;
  const qs = new URLSearchParams({ projectId: p.vercelProject, target: "production", limit: "1" });
  if (team) qs.set("teamId", team);
  try {
    const { data } = await fetchJson<{ deployments: Deployment[] }>(
      `https://api.vercel.com/v6/deployments?${qs}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    const d = data.deployments[0];
    if (!d) return { level: "idle", label: "Never deployed" };
    const state = (d.state ?? d.readyState ?? "UNKNOWN").toUpperCase();
    const level =
      state === "READY" ? "good" : state === "ERROR" || state === "CANCELED" ? "critical" : "warning";
    const pretty = state.charAt(0) + state.slice(1).toLowerCase();
    return {
      level,
      label: `${pretty} · ${timeAgo(d.createdAt)}`,
      detail: `Latest production deployment ${d.url} is ${state}`,
      href: `https://${d.url}`,
    };
  } catch (err) {
    return failed("Vercel", err);
  }
}
