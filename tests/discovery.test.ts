import { describe, expect, it } from "vitest";
import {
  autoStage,
  buildProjects,
  nameVariants,
  prettyName,
  productBelongsTo,
  sameName,
  type GhRepo,
  type StripeProduct,
} from "@/lib/discovery";

const NOW = Date.parse("2026-11-30T00:00:00Z");
const daysAgo = (d: number) => new Date(NOW - d * 86_400_000).toISOString();

const repo = (name: string, extra: Partial<GhRepo> = {}): GhRepo => ({
  name,
  full_name: `tom-gehling/${name}`,
  owner: { login: "tom-gehling" },
  fork: false,
  archived: false,
  is_template: false,
  pushed_at: daysAgo(2),
  default_branch: "main",
  ...extra,
});
const product = (id: string, name: string, extra: Partial<StripeProduct> = {}): StripeProduct => ({
  id,
  name,
  active: true,
  ...extra,
});

const config = {
  discovery: {
    githubOwner: "tom-gehling",
    maxAgeDays: 120,
    parkedAfterDays: 30,
    exclude: [/weekly\s*-?\s*fifty/i, /^headquarters$/i],
  },
  overrides: { lockinapp: { name: "LockIn", stage: "testflight" as const }, secret: { hide: true } },
  extraProjects: [{ slug: "exercise-testing", name: "Stagewise", url: "https://exercise-testing.tomgehling.com" }],
};

const run = (input: Partial<Parameters<typeof buildProjects>[0]>) =>
  buildProjects({ repos: [], products: [], vercel: [], sentry: [], supabase: [], now: NOW, config, ...input });

describe("name matching", () => {
  it("treats case, punctuation and an App suffix as the same name", () => {
    expect(sameName("LockInApp", "LockIn")).toBe(true);
    expect(sameName("firefly-maze", "Firefly Maze")).toBe(true);
    expect(sameName("tagtally", "animaldex")).toBe(false);
    expect(nameVariants("ab")).toEqual([]); // too short to match anything
  });

  it("matches product names that start with the repo name", () => {
    expect(productBelongsTo("LockIn Pro", "lockinapp")).toBe(true);
    expect(productBelongsTo("TagTally Monthly", "tagtally")).toBe(true);
    expect(productBelongsTo("Tag", "tagtally")).toBe(false);
  });

  it("makes readable names from repo names", () => {
    expect(prettyName("venueLoyalty")).toBe("Venue Loyalty");
    expect(prettyName("firefly-maze")).toBe("Firefly Maze");
  });
});

describe("buildProjects", () => {
  it("keeps only recent, own, non-fork, non-archived, non-template, non-excluded repos", () => {
    const out = run({
      repos: [
        repo("firefly-maze"),
        repo("old-uni-thing", { pushed_at: daysAgo(400) }),
        repo("someone-elses", { owner: { login: "other" } }),
        repo("forked", { fork: true }),
        repo("archived", { archived: true }),
        repo("app-factory-template", { is_template: true }),
        repo("weeklyfifty"),
        repo("weeklyFiftyNet"),
        repo("headquarters"),
      ],
    });
    expect(out.map((p) => p.slug).sort()).toEqual(["exercise-testing", "firefly-maze"]);
  });

  it("joins Stripe products to repos by metadata.app or name, else makes a Stripe-only project", () => {
    const out = run({
      repos: [repo("LockInApp"), repo("tagtally")],
      products: [
        product("prod_1", "LockIn Pro"),
        product("prod_2", "Anything", { metadata: { app: "tagtally" } }),
        product("prod_3", "Care Plan"),
        product("prod_4", "Old archived thing", { active: false }),
      ],
    });
    const by = Object.fromEntries(out.map((p) => [p.slug, p]));
    expect(by.lockinapp.stripeProductIds).toEqual(["prod_1"]);
    expect(by.lockinapp.sources).toEqual(["github", "stripe"]);
    expect(by.tagtally.stripeProductIds).toEqual(["prod_2"]);
    expect(by["care-plan"]).toMatchObject({ name: "Care Plan", sources: ["stripe"], stripeProductIds: ["prod_3"] });
    expect(out.find((p) => p.stripeProductIds.includes("prod_4"))).toBeUndefined();
  });

  it("finds Vercel (with custom domain), Sentry and Supabase by name", () => {
    const [p] = run({
      repos: [repo("firefly-maze", { homepage: "https://example.org" })],
      vercel: [
        {
          id: "prj_1",
          name: "firefly-maze",
          link: { repo: "firefly-maze" },
          targets: { production: { alias: ["firefly-maze.vercel.app", "firefly-maze.tomgehling.com"] } },
        },
      ],
      sentry: [{ slug: "firefly-maze" }, { slug: "tagtally" }],
      supabase: [{ id: "pzy", ref: "pzy", name: "firefly-maze", status: "INACTIVE" }],
      config: { ...config, extraProjects: [] },
    });
    expect(p).toMatchObject({
      vercelProject: "firefly-maze",
      url: "https://firefly-maze.tomgehling.com",
      sentryProject: "firefly-maze",
      supabaseRef: "pzy",
      supabaseStatus: "INACTIVE",
    });
  });

  it("matches Supabase 'LockIn' to repo 'LockInApp' and applies overrides", () => {
    const [p] = run({
      repos: [repo("LockInApp", { pushed_at: daysAgo(90) })],
      supabase: [{ id: "axn", name: "LockIn", status: "ACTIVE_HEALTHY" }],
      config: { ...config, extraProjects: [] },
    });
    expect(p).toMatchObject({ name: "LockIn", stage: "testflight", stageLocked: true, supabaseRef: "axn" });
  });

  it("hides projects marked hide", () => {
    expect(run({ repos: [repo("secret")], config: { ...config, extraProjects: [] } })).toEqual([]);
  });

  it("uses a stage-* GitHub topic as the stage", () => {
    const [p] = run({ repos: [repo("alpha", { topics: ["stage-live", "nextjs"] })], config: { ...config, extraProjects: [] } });
    expect(p).toMatchObject({ stage: "live", stageLocked: true });
  });

  it("merges a manual extra into a discovered project with the same name", () => {
    const out = run({ repos: [repo("exercise-testing")] });
    expect(out).toHaveLength(1);
    expect(out[0].sources).toEqual(["github"]);
  });
});

describe("autoStage", () => {
  it("is live when earning, building when recently pushed, parked otherwise", () => {
    expect(autoStage({ pushedAt: daysAgo(200), hasMrr: true }, NOW, 30)).toBe("live");
    expect(autoStage({ pushedAt: daysAgo(5), hasMrr: false }, NOW, 30)).toBe("building");
    expect(autoStage({ pushedAt: daysAgo(45), hasMrr: false }, NOW, 30)).toBe("parked");
    expect(autoStage({ hasMrr: false }, NOW, 30)).toBe("building");
  });
});
