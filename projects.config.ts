/**
 * HQ finds projects by itself:
 *   - GitHub: your own repos pushed in the last `maxAgeDays` days
 *     (not forks, archived, template or excluded repos)
 *   - Stripe: active products (a product joins a repo when its `metadata.app`
 *     or its name matches the repo name; otherwise it becomes its own project)
 * and then matches each project to its Vercel, Sentry and Supabase project by name.
 *
 * This file is only for the things that can't be found that way.
 */

export type Stage = "live" | "preview" | "testflight" | "building" | "parked";
export type Source = "github" | "stripe" | "manual";

export type Project = {
  /** Lowercase key, e.g. the repo name. Use this in overrides and Stripe `metadata.app`. */
  slug: string;
  name: string;
  stage: Stage;
  sources: Source[];
  description?: string;
  /** Public URL checked for uptime. Found from Vercel's production domain or the repo's website field. */
  url?: string;
  healthPath?: string;
  vercelProject?: string;
  githubRepo?: string; // owner/name
  githubBranch?: string;
  pushedAt?: string;
  sentryProject?: string;
  supabaseRef?: string;
  supabaseStatus?: string;
  stripeProductIds: string[];
  /** Income Stripe can't see (App Store, client care plans), in cents per month. */
  manualMrr?: { amount: number; currency: string; note?: string };
};

export type Override = Partial<Omit<Project, "slug" | "sources" | "stripeProductIds">> & {
  /** Leave the project off the dashboard. */
  hide?: boolean;
  stripeProductIds?: string[];
};

export const discovery = {
  githubOwner: "tom-gehling",
  /** Repos not pushed to in this many days are ignored. */
  maxAgeDays: Number(process.env.HQ_MAX_AGE_DAYS || 120),
  /** No push in this many days and no MRR → shown as "Parked". */
  parkedAfterDays: 30,
  /** Never shown or queried. Matched case-insensitively against repo and product names. */
  exclude: [/weekly\s*-?\s*fifty/i, /^headquarters$/i, /^tom-gehling$/i, /^app-factory-template$/i],
};

/** Keyed by slug (repo name, lowercase). Anything set here wins over what was discovered. */
export const overrides: Record<string, Override> = {
  lockinapp: { name: "LockIn", stage: "testflight" },
  "firefly-maze": { stage: "preview" },
  tagtally: { name: "TagTally" },
  animaldex: { name: "AnimalDex" },
  venueloyalty: { name: "Venue Loyalty" },
};

/** Projects with no repo or Stripe product yet. */
export const extraProjects: (Override & { slug: string; name: string })[] = [
  {
    slug: "exercise-testing",
    name: "Stagewise",
    stage: "preview",
    url: "https://exercise-testing.tomgehling.com",
  },
];

/** The currency headline MRR is shown in. Other currencies are listed separately, never converted. */
export const PRIMARY_CURRENCY = (process.env.HQ_CURRENCY || "aud").toLowerCase();
