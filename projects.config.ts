/**
 * Every project HQ tracks. Add a project by adding an entry; every field except
 * slug/name/stage is optional, and a missing field just hides that check.
 *
 * Stripe MRR is attributed to a project when the subscription's or price's
 * `metadata.app` equals the slug, or its product id is listed in `stripeProductIds`.
 */
export type Stage = "live" | "preview" | "building" | "testflight" | "parked";

export type ProjectConfig = {
  slug: string;
  name: string;
  stage: Stage;
  kind: "web" | "mobile" | "web + mobile";
  /** Public URL checked for uptime. */
  url?: string;
  /** Path appended to url for the uptime check (default "/"). */
  healthPath?: string;
  /** Vercel project name or id (team tg-development). */
  vercelProject?: string;
  /** GitHub repo, owner/name. Latest workflow run per workflow on the default branch. */
  githubRepo?: string;
  githubBranch?: string;
  /** Sentry project slug (org tom-gehling-apps). */
  sentryProject?: string;
  /** Supabase project ref. */
  supabaseRef?: string;
  stripeProductIds?: string[];
  /** Income Stripe can't see yet (App Store, client care plans), in minor units (cents). */
  manualMrr?: { amount: number; currency: string; note?: string };
};

export const projects: ProjectConfig[] = [
  {
    slug: "firefly-maze",
    name: "Firefly Maze",
    stage: "preview",
    kind: "web",
    url: "https://firefly-maze.tomgehling.com",
    vercelProject: "firefly-maze",
    githubRepo: "tom-gehling/firefly-maze",
    sentryProject: "firefly-maze",
    supabaseRef: "pzyrlvetaxzqqkksjehz",
  },
  {
    slug: "tagtally",
    name: "TagTally",
    stage: "building",
    kind: "web + mobile",
    url: "https://tagtally.tomgehling.com",
    vercelProject: "tagtally",
    githubRepo: "tom-gehling/tagtally",
    sentryProject: "tagtally",
    supabaseRef: "lejstyesebzbjsbpkaiq",
  },
  {
    slug: "lockin",
    name: "LockIn",
    stage: "testflight",
    kind: "mobile",
    githubRepo: "tom-gehling/LockInApp",
    supabaseRef: "axntmdjlzedhbwijulwt",
  },
  {
    slug: "exercise-testing",
    name: "Stagewise",
    stage: "preview",
    kind: "web",
    url: "https://exercise-testing.tomgehling.com",
    vercelProject: "exercise-testing",
    supabaseRef: "bvsfmtswygkmhnxkiged",
  },
  {
    slug: "venue-loyalty",
    name: "Venue Loyalty",
    stage: "building",
    kind: "web",
    githubRepo: "tom-gehling/venueLoyalty",
  },
  {
    slug: "animaldex",
    name: "AnimalDex",
    stage: "parked",
    kind: "mobile",
    githubRepo: "tom-gehling/animalDex",
    supabaseRef: "mkbwafvjhecidrirvdnr",
  },
];

/** The currency headline MRR is shown in. Other currencies are listed separately, never converted. */
export const PRIMARY_CURRENCY = (process.env.HQ_CURRENCY || "aud").toLowerCase();
