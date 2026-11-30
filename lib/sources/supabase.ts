import type { Project } from "@/projects.config";
import { type Check, noToken, notConfigured } from "./types";

/** Status comes from the one account-wide project list fetched during discovery. */
export function checkSupabase(p: Project): Check {
  if (!process.env.SUPABASE_ACCESS_TOKEN) return p.supabaseRef ? noToken("SUPABASE_ACCESS_TOKEN") : notConfigured("Supabase project");
  if (!p.supabaseRef) return notConfigured("Supabase project");
  const href = `https://supabase.com/dashboard/project/${p.supabaseRef}`;
  if (!p.supabaseStatus) return { level: "warning", label: "Not found", detail: `No Supabase project ${p.supabaseRef} in this account`, href };
  return supabaseStatus(p.supabaseStatus, p, href);
}

export function supabaseStatus(status: string, p: Pick<Project, "stage">, href?: string): Check {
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
