import type { ProjectConfig } from "@/projects.config";
import { type Check, failed, fetchJson, noToken, notConfigured } from "./types";

export async function checkSupabase(p: ProjectConfig): Promise<Check> {
  if (!p.supabaseRef) return notConfigured("Supabase project");
  const token = process.env.SUPABASE_ACCESS_TOKEN;
  if (!token) return noToken("SUPABASE_ACCESS_TOKEN");
  try {
    const { data } = await fetchJson<{ status: string; name: string }>(
      `https://api.supabase.com/v1/projects/${p.supabaseRef}`,
      { headers: { Authorization: `Bearer ${token}` } },
    );
    return supabaseStatus(data.status, p, `https://supabase.com/dashboard/project/${p.supabaseRef}`);
  } catch (err) {
    return failed("Supabase", err);
  }
}

export function supabaseStatus(status: string, p: Pick<ProjectConfig, "stage">, href?: string): Check {
  if (status === "ACTIVE_HEALTHY") return { level: "good", label: "Healthy", href };
  if (status === "INACTIVE" || status === "PAUSING") {
    // A paused database only matters once real users depend on it.
    return {
      level: p.stage === "live" ? "critical" : "idle",
      label: "Paused",
      detail: "Free-plan project is paused",
      href,
    };
  }
  if (status === "COMING_UP" || status === "RESTORING" || status === "UPGRADING") {
    return { level: "warning", label: "Starting", detail: status, href };
  }
  return { level: "critical", label: status.toLowerCase().replace(/_/g, " "), detail: status, href };
}
