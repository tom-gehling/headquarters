import "server-only";
import { PRIMARY_CURRENCY, discovery, type Project, type Stage } from "@/projects.config";
import { autoStage, discoverProjects } from "./discovery";
import { checkUptime } from "./sources/uptime";
import { checkVercel } from "./sources/vercel";
import { checkGithub } from "./sources/github";
import { checkSentry } from "./sources/sentry";
import { checkSupabase } from "./sources/supabase";
import { fetchMrr, type MrrByCurrency, type MrrResult } from "./sources/stripe";
import type { Check, Level } from "./sources/types";
import { overallLevel } from "./health-level";

export type ProjectHealth = {
  project: Project;
  overall: Level;
  site: Check;
  deploy: Check;
  ci: Check;
  errors: Check & { count?: number };
  database: Check;
  mrr: MrrByCurrency;
};

const STAGE_ORDER: Record<Stage, number> = { live: 0, preview: 1, testflight: 2, building: 3, parked: 4 };

function addMrr(into: MrrByCurrency, from: MrrByCurrency | undefined) {
  for (const [cur, amt] of Object.entries(from ?? {})) into[cur] = (into[cur] ?? 0) + amt;
}

export async function loadDashboard() {
  const { projects: discovered, status } = await discoverProjects();
  const mrr: MrrResult = await fetchMrr(discovered);
  const now = Date.now();

  const total: MrrByCurrency = {};
  if (mrr.ok) addMrr(total, mrr.total);

  const projects = discovered.map(({ stageLocked, ...p }) => {
    const projectMrr: MrrByCurrency = {};
    if (mrr.ok) addMrr(projectMrr, mrr.byProject[p.slug]);
    if (p.manualMrr) {
      const cur = p.manualMrr.currency.toLowerCase();
      addMrr(projectMrr, { [cur]: p.manualMrr.amount });
      addMrr(total, { [cur]: p.manualMrr.amount });
    }
    const hasMrr = Object.values(projectMrr).some((v) => v > 0);
    const stage = stageLocked ? p.stage : autoStage({ pushedAt: p.pushedAt, hasMrr }, now, discovery.parkedAfterDays);
    return { project: { ...p, stage } as Project, mrr: projectMrr };
  });

  const health: ProjectHealth[] = await Promise.all(
    projects.map(async ({ project, mrr: projectMrr }) => {
      const [site, deploy, ci, errors] = await Promise.all([
        checkUptime(project),
        checkVercel(project),
        checkGithub(project),
        checkSentry(project),
      ]);
      const database = checkSupabase(project);
      return {
        project,
        site,
        deploy,
        ci,
        errors,
        database,
        mrr: projectMrr,
        overall: overallLevel([site, deploy, ci, errors, database]),
      };
    }),
  );

  const primaryAmount = (m: MrrByCurrency) => m[PRIMARY_CURRENCY] ?? 0;
  health.sort(
    (a, b) =>
      primaryAmount(b.mrr) - primaryAmount(a.mrr) ||
      STAGE_ORDER[a.project.stage] - STAGE_ORDER[b.project.stage] ||
      a.project.name.localeCompare(b.project.name),
  );

  const describe = (s: { ok: boolean; reason?: string; detail?: string }) =>
    s.ok ? "connected" : s.reason === "no-token" ? "not connected" : `error: ${s.detail ?? "unknown"}`;

  return {
    generatedAt: new Date().toISOString(),
    primaryCurrency: PRIMARY_CURRENCY,
    health,
    total,
    unattributed: mrr.ok ? (mrr.byProject._other ?? {}) : {},
    mrr,
    maxAgeDays: discovery.maxAgeDays,
    sources: {
      GitHub: { ok: status.github.ok, text: describe(status.github) },
      Stripe: { ok: status.stripe.ok, text: describe(status.stripe) },
      Vercel: { ok: status.vercel.ok, text: describe(status.vercel) },
      Sentry: { ok: status.sentry.ok, text: describe(status.sentry) },
      Supabase: { ok: status.supabase.ok, text: describe(status.supabase) },
    },
  };
}

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
