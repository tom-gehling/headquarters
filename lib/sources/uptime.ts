import type { ProjectConfig } from "@/projects.config";
import { type Check, notConfigured } from "./types";

export async function checkUptime(p: ProjectConfig): Promise<Check> {
  if (!p.url) return notConfigured("Public URL");
  const target = new URL(p.healthPath ?? "/", p.url).toString();
  const started = performance.now();
  try {
    const res = await fetch(target, {
      method: "GET",
      redirect: "follow",
      cache: "no-store",
      signal: AbortSignal.timeout(8000),
      headers: { "user-agent": "tomgehling-hq-uptime/1.0" },
    });
    const ms = Math.round(performance.now() - started);
    const up = res.status < 400;
    return {
      level: !up ? "critical" : ms > 3000 ? "warning" : "good",
      label: `${res.status} · ${ms} ms`,
      detail: `${target} answered ${res.status} in ${ms} ms`,
      href: p.url,
    };
  } catch (err) {
    return {
      level: "critical",
      label: "Down",
      detail: `${target}: ${err instanceof Error ? err.message : String(err)}`,
      href: p.url,
    };
  }
}
