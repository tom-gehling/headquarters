import "server-only";
import { PRIMARY_CURRENCY, projects, type ProjectConfig } from "@/projects.config";
import { checkUptime } from "./sources/uptime";
import { checkVercel } from "./sources/vercel";
import { checkGithub } from "./sources/github";
import { checkSentry } from "./sources/sentry";
import { checkSupabase } from "./sources/supabase";
import { fetchMrr, type MrrByCurrency, type MrrResult } from "./sources/stripe";
import type { Check, Level } from "./sources/types";
import { overallLevel } from "./health-level";

export type ProjectHealth = {
  project: ProjectConfig;
  overall: Level;
  site: Check;
  deploy: Check;
  ci: Check;
  errors: Check & { count?: number };
  database: Check;
  mrr: MrrByCurrency;
};

function addMrr(into: MrrByCurrency, from: MrrByCurrency | undefined) {
  for (const [cur, amt] of Object.entries(from ?? {})) into[cur] = (into[cur] ?? 0) + amt;
}

export async function loadDashboard() {
  const [mrr, rows] = await Promise.all([
    fetchMrr(),
    Promise.all(
      projects.map(async (project) => {
        const [site, deploy, ci, errors, database] = await Promise.all([
          checkUptime(project),
          checkVercel(project),
          checkGithub(project),
          checkSentry(project),
          checkSupabase(project),
        ]);
        return { project, site, deploy, ci, errors, database };
      }),
    ),
  ]);

  const total: MrrByCurrency = {};
  if (mrr.ok) addMrr(total, mrr.total);

  const health: ProjectHealth[] = rows.map((r) => {
    const projectMrr: MrrByCurrency = {};
    if (mrr.ok) addMrr(projectMrr, mrr.byProject[r.project.slug]);
    if (r.project.manualMrr) {
      const { amount, currency } = r.project.manualMrr;
      addMrr(projectMrr, { [currency.toLowerCase()]: amount });
      addMrr(total, { [currency.toLowerCase()]: amount });
    }
    return {
      ...r,
      mrr: projectMrr,
      overall: overallLevel([r.site, r.deploy, r.ci, r.errors, r.database]),
    };
  });

  const unattributed: MrrByCurrency = mrr.ok ? (mrr.byProject._other ?? {}) : {};

  return {
    generatedAt: new Date().toISOString(),
    primaryCurrency: PRIMARY_CURRENCY,
    health,
    total,
    unattributed,
    mrr: mrr as MrrResult,
    sources: {
      vercel: Boolean(process.env.VERCEL_TOKEN),
      github: Boolean(process.env.GITHUB_TOKEN),
      sentry: Boolean(process.env.SENTRY_TOKEN),
      supabase: Boolean(process.env.SUPABASE_ACCESS_TOKEN),
      stripe: Boolean(process.env.STRIPE_API_KEY),
    },
  };
}

export type Dashboard = Awaited<ReturnType<typeof loadDashboard>>;
