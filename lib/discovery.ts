import {
  discovery as defaultDiscovery,
  extraProjects as defaultExtras,
  overrides as defaultOverrides,
  type Override,
  type Project,
  type Stage,
} from "@/projects.config";

/* ───────────── Raw shapes (only the fields HQ uses) ───────────── */

export type GhRepo = {
  name: string;
  full_name: string;
  owner: { login: string };
  fork: boolean;
  archived: boolean;
  is_template?: boolean;
  pushed_at: string;
  homepage?: string | null;
  description?: string | null;
  topics?: string[];
  default_branch: string;
};
export type StripeProduct = { id: string; name: string; active: boolean; metadata?: Record<string, string> };
export type VercelProject = {
  id: string;
  name: string;
  link?: { type?: string; repo?: string; org?: string } | null;
  targets?: { production?: { alias?: string[] } | null } | null;
  alias?: { domain: string }[];
};
export type SentryProject = { slug: string; name?: string };
export type SupabaseProject = { ref?: string; id: string; name: string; status: string };

export type DiscoveryInput = {
  repos: GhRepo[];
  products: StripeProduct[];
  vercel: VercelProject[];
  sentry: SentryProject[];
  supabase: SupabaseProject[];
  now?: number;
  config?: {
    discovery?: typeof defaultDiscovery;
    overrides?: Record<string, Override>;
    extraProjects?: typeof defaultExtras;
  };
};

/** A discovered project, before MRR is known. `stageLocked` = set by override or GitHub topic. */
export type DiscoveredProject = Project & { stageLocked: boolean };

/* ───────────── Name matching ───────────── */

export const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");

/** "LockInApp" and "LockIn" are the same project; so are "firefly-maze" and "Firefly Maze". */
export function nameVariants(s: string): string[] {
  const n = norm(s);
  return [...new Set([n, n.replace(/app$/, "")])].filter((v) => v.length >= 3);
}

export function sameName(a: string, b: string): boolean {
  const vb = nameVariants(b);
  return nameVariants(a).some((v) => vb.includes(v));
}

/** A product called "LockIn Pro" belongs to repo "LockInApp". */
export function productBelongsTo(productName: string, key: string): boolean {
  if (sameName(productName, key)) return true;
  const p = norm(productName);
  return nameVariants(key).some((v) => v.length >= 5 && p.startsWith(v));
}

export const slugify = (s: string) =>
  s.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");

/** "venueLoyalty" → "Venue Loyalty", "firefly-maze" → "Firefly Maze". */
export function prettyName(repo: string): string {
  return repo
    .replace(/([a-z0-9])([A-Z])/g, "$1 $2")
    .replace(/[-_]+/g, " ")
    .replace(/\b\w/g, (c) => c.toUpperCase())
    .trim();
}

const STAGES: Stage[] = ["live", "preview", "testflight", "building", "parked"];

/** No override: earning → live; pushed recently → building; else parked. */
export function autoStage(p: { pushedAt?: string; hasMrr: boolean }, now: number, parkedAfterDays: number): Stage {
  if (p.hasMrr) return "live";
  if (p.pushedAt && now - Date.parse(p.pushedAt) <= parkedAfterDays * 86_400_000) return "building";
  return p.pushedAt ? "parked" : "building";
}

function customDomain(v: VercelProject): string | undefined {
  const domains = [...(v.targets?.production?.alias ?? []), ...(v.alias ?? []).map((a) => a.domain)];
  const custom = domains.find((d) => !d.endsWith(".vercel.app"));
  return custom ? `https://${custom}` : undefined;
}

/* ───────────── Build ───────────── */

export function buildProjects(input: DiscoveryInput): DiscoveredProject[] {
  const now = input.now ?? Date.now();
  const cfg = input.config?.discovery ?? defaultDiscovery;
  const overrides = input.config?.overrides ?? defaultOverrides;
  const extras = input.config?.extraProjects ?? defaultExtras;
  const excluded = (name: string) => cfg.exclude.some((re) => re.test(name));
  const byKey = new Map<string, DiscoveredProject>();

  // 1. GitHub repos
  for (const r of input.repos) {
    if (r.owner.login.toLowerCase() !== cfg.githubOwner.toLowerCase()) continue;
    if (r.fork || r.archived || r.is_template || excluded(r.name)) continue;
    if (now - Date.parse(r.pushed_at) > cfg.maxAgeDays * 86_400_000) continue;
    const topicStage = (r.topics ?? [])
      .map((t) => t.replace(/^stage-/, ""))
      .find((t): t is Stage => STAGES.includes(t as Stage) && (r.topics ?? []).includes(`stage-${t}`));
    const slug = r.name.toLowerCase();
    byKey.set(slug, {
      slug,
      name: prettyName(r.name),
      stage: topicStage ?? "building",
      stageLocked: Boolean(topicStage),
      sources: ["github"],
      description: r.description ?? undefined,
      url: r.homepage && /^https?:\/\//.test(r.homepage) ? r.homepage : undefined,
      githubRepo: r.full_name,
      githubBranch: r.default_branch,
      pushedAt: r.pushed_at,
      stripeProductIds: [],
    });
  }

  // 2. Stripe products: join a repo by metadata.app or name, else become a project.
  for (const prod of input.products) {
    if (excluded(prod.name)) continue;
    const app = prod.metadata?.app?.trim();
    let target: DiscoveredProject | undefined;
    if (app) target = [...byKey.values()].find((p) => p.slug === app.toLowerCase() || sameName(app, p.slug));
    if (!target) target = [...byKey.values()].find((p) => productBelongsTo(prod.name, p.slug));
    if (!target) {
      if (!prod.active) continue; // archived product, nothing to show (its MRR lands in "not linked")
      const slug = app ? app.toLowerCase() : slugify(prod.name);
      target = byKey.get(slug);
      if (!target) {
        target = {
          slug,
          name: app ? prettyName(app) : prod.name,
          stage: "building",
          stageLocked: false,
          sources: [],
          stripeProductIds: [],
        };
        byKey.set(slug, target);
      }
    }
    target.stripeProductIds.push(prod.id);
    if (!target.sources.includes("stripe")) target.sources.push("stripe");
  }

  // 3. Manual extras (merged into a discovered project if the names match).
  for (const extra of extras) {
    const existing = [...byKey.values()].find((p) => sameName(p.slug, extra.slug));
    if (!existing) {
      byKey.set(extra.slug, {
        stage: "building",
        ...extra,
        stageLocked: Boolean(extra.stage),
        sources: ["manual"],
        stripeProductIds: extra.stripeProductIds ?? [],
      } as DiscoveredProject);
    }
  }

  // 4. Match Vercel, Sentry, Supabase by name; then apply overrides.
  const out: DiscoveredProject[] = [];
  for (const p of byKey.values()) {
    const repoName = p.githubRepo?.split("/")[1];
    const v = input.vercel.find(
      (x) => (x.link?.repo && repoName && x.link.repo.toLowerCase() === repoName.toLowerCase()) || sameName(x.name, p.slug),
    );
    if (v) {
      p.vercelProject = v.name;
      p.url = customDomain(v) ?? p.url;
    }
    const s = input.sentry.find((x) => sameName(x.slug, p.slug));
    if (s) p.sentryProject = s.slug;
    const db = input.supabase.find((x) => sameName(x.name, p.slug));
    if (db) {
      p.supabaseRef = db.ref ?? db.id;
      p.supabaseStatus = db.status;
    }

    const o = overrides[p.slug];
    if (o?.hide) continue;
    if (o) {
      const { hide: _hide, stripeProductIds, ...rest } = o;
      Object.assign(p, rest);
      if (stripeProductIds) p.stripeProductIds.push(...stripeProductIds);
      if (o.stage) p.stageLocked = true;
      if (o.supabaseRef) {
        p.supabaseStatus = input.supabase.find((x) => (x.ref ?? x.id) === o.supabaseRef)?.status;
      }
    }
    // Extras can carry the same fields as overrides (e.g. a manual supabaseRef).
    if (p.supabaseRef && !p.supabaseStatus) {
      p.supabaseStatus = input.supabase.find((x) => (x.ref ?? x.id) === p.supabaseRef)?.status;
    }
    if (!p.stageLocked) p.stage = autoStage({ pushedAt: p.pushedAt, hasMrr: false }, now, cfg.parkedAfterDays);
    out.push(p);
  }
  return out;
}

/* ───────────── Fetchers (each optional) ───────────── */

export type Fetched<T> = { ok: true; data: T } | { ok: false; reason: "no-token" | "error"; detail?: string };

async function getJson<T>(url: string, headers: Record<string, string>, revalidate = 300): Promise<T> {
  const res = await fetch(url, { headers, signal: AbortSignal.timeout(10_000), next: { revalidate } });
  if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text().catch(() => "")).slice(0, 160)}`);
  return (await res.json()) as T;
}

async function guard<T>(token: string | undefined, fn: (token: string) => Promise<T>): Promise<Fetched<T>> {
  if (!token) return { ok: false, reason: "no-token" };
  try {
    return { ok: true, data: await fn(token) };
  } catch (err) {
    return { ok: false, reason: "error", detail: err instanceof Error ? err.message : String(err) };
  }
}

export const fetchRepos = () =>
  guard(process.env.GITHUB_TOKEN, async (token) => {
    const out: GhRepo[] = [];
    for (let page = 1; page <= 5; page++) {
      const batch = await getJson<GhRepo[]>(
        `https://api.github.com/user/repos?affiliation=owner&sort=pushed&per_page=100&page=${page}`,
        { Authorization: `Bearer ${token}`, Accept: "application/vnd.github+json", "X-GitHub-Api-Version": "2022-11-28" },
      );
      out.push(...batch);
      if (batch.length < 100) break;
    }
    return out;
  });

export const fetchProducts = () =>
  guard(process.env.STRIPE_API_KEY, async (key) => {
    const out: StripeProduct[] = [];
    let after: string | undefined;
    for (let page = 0; page < 10; page++) {
      const qs = new URLSearchParams({ limit: "100" });
      if (after) qs.set("starting_after", after);
      const body = await getJson<{ data: StripeProduct[]; has_more: boolean }>(
        `https://api.stripe.com/v1/products?${qs}`,
        { Authorization: `Bearer ${key}` },
      );
      out.push(...body.data);
      if (!body.has_more || body.data.length === 0) break;
      after = body.data[body.data.length - 1].id;
    }
    return out;
  });

export const fetchVercelProjects = () =>
  guard(process.env.VERCEL_TOKEN, async (token) => {
    const qs = new URLSearchParams({ limit: "100" });
    if (process.env.VERCEL_TEAM_ID) qs.set("teamId", process.env.VERCEL_TEAM_ID);
    const body = await getJson<{ projects: VercelProject[] }>(`https://api.vercel.com/v10/projects?${qs}`, {
      Authorization: `Bearer ${token}`,
    });
    return body.projects;
  });

export const fetchSentryProjects = () =>
  guard(process.env.SENTRY_TOKEN, async (token) => {
    const org = process.env.SENTRY_ORG || "tom-gehling-apps";
    const base = (process.env.SENTRY_BASE_URL || "https://sentry.io").replace(/\/$/, "");
    return getJson<SentryProject[]>(`${base}/api/0/organizations/${org}/projects/`, {
      Authorization: `Bearer ${token}`,
    });
  });

export const fetchSupabaseProjects = () =>
  guard(process.env.SUPABASE_ACCESS_TOKEN, (token) =>
    getJson<SupabaseProject[]>("https://api.supabase.com/v1/projects", { Authorization: `Bearer ${token}` }, 60),
  );

export async function discoverProjects() {
  const [repos, products, vercel, sentry, supabase] = await Promise.all([
    fetchRepos(),
    fetchProducts(),
    fetchVercelProjects(),
    fetchSentryProjects(),
    fetchSupabaseProjects(),
  ]);
  const projects = buildProjects({
    repos: repos.ok ? repos.data : [],
    products: products.ok ? products.data : [],
    vercel: vercel.ok ? vercel.data : [],
    sentry: sentry.ok ? sentry.data : [],
    supabase: supabase.ok ? supabase.data : [],
  });
  return { projects, status: { github: repos, stripe: products, vercel, sentry, supabase } };
}
