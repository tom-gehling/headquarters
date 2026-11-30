import type { ProjectConfig } from "@/projects.config";
import { type Check, failed, fetchJson, noToken, notConfigured, timeAgo } from "./types";

type Run = {
  workflow_id: number;
  name: string;
  status: string;
  conclusion: string | null;
  html_url: string;
  created_at: string;
};

/** Latest completed run of each workflow on the branch; any failure makes the project "failing". */
export async function checkGithub(p: ProjectConfig): Promise<Check> {
  if (!p.githubRepo) return notConfigured("GitHub repo");
  const token = process.env.GITHUB_TOKEN;
  if (!token) return noToken("GITHUB_TOKEN");
  const branch = p.githubBranch ?? "main";
  try {
    const { data } = await fetchJson<{ workflow_runs: Run[] }>(
      `https://api.github.com/repos/${p.githubRepo}/actions/runs?branch=${encodeURIComponent(branch)}&per_page=40`,
      {
        headers: {
          Authorization: `Bearer ${token}`,
          Accept: "application/vnd.github+json",
          "X-GitHub-Api-Version": "2022-11-28",
        },
      },
    );
    return summariseRuns(data.workflow_runs, p.githubRepo);
  } catch (err) {
    return failed("GitHub", err);
  }
}

export function summariseRuns(runs: Run[], repo: string): Check {
  const latest = new Map<number, Run>();
  for (const run of runs) {
    if (run.status !== "completed") continue;
    if (!latest.has(run.workflow_id)) latest.set(run.workflow_id, run); // API returns newest first
  }
  const href = `https://github.com/${repo}/actions`;
  if (latest.size === 0) return { level: "idle", label: "No runs", href };
  const all = [...latest.values()];
  const failing = all.filter((r) => r.conclusion === "failure" || r.conclusion === "timed_out");
  const newest = all.reduce((a, b) => (a.created_at > b.created_at ? a : b));
  if (failing.length > 0) {
    return {
      level: "critical",
      label: `${failing.length} of ${all.length} failing`,
      detail: `Failing: ${failing.map((r) => r.name).join(", ")}`,
      href: failing[0].html_url,
    };
  }
  return {
    level: "good",
    label: `Passing · ${timeAgo(newest.created_at)}`,
    detail: `${all.length} workflows green: ${all.map((r) => r.name).join(", ")}`,
    href,
  };
}
