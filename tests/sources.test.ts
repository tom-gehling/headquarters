import { describe, expect, it } from "vitest";
import { aggregate, attributeToProject, subscriptionMrr, type StripeSubscription } from "@/lib/sources/stripe";
import { summariseRuns } from "@/lib/sources/github";
import { supabaseStatus } from "@/lib/sources/supabase";
import { overallLevel } from "@/lib/health-level";
import type { ProjectConfig } from "@/projects.config";

const list: ProjectConfig[] = [
  { slug: "alpha", name: "Alpha", stage: "live", kind: "web", stripeProductIds: ["prod_A"] },
  { slug: "beta", name: "Beta", stage: "live", kind: "web" },
];

function sub(partial: Partial<StripeSubscription> & { price?: Partial<StripeSubscription["items"]["data"][0]["price"]>; quantity?: number }): StripeSubscription {
  const { price, quantity, ...rest } = partial;
  return {
    id: "sub_1",
    status: "active",
    currency: "aud",
    items: {
      data: [
        {
          quantity: quantity ?? 1,
          price: {
            id: "price_1",
            product: "prod_X",
            unit_amount: 1000,
            currency: "aud",
            recurring: { interval: "month", interval_count: 1 },
            ...price,
          },
        },
      ],
    },
    ...rest,
  };
}

describe("subscriptionMrr", () => {
  it("normalises intervals to a month", () => {
    expect(subscriptionMrr(sub({})).amount).toBe(1000);
    expect(subscriptionMrr(sub({ price: { unit_amount: 12000, recurring: { interval: "year", interval_count: 1 } } })).amount).toBe(1000);
    expect(subscriptionMrr(sub({ price: { unit_amount: 3000, recurring: { interval: "month", interval_count: 3 } } })).amount).toBe(1000);
    expect(subscriptionMrr(sub({ price: { unit_amount: 1000, recurring: { interval: "week", interval_count: 1 } } })).amount).toBe(4333);
  });

  it("multiplies by quantity", () => {
    expect(subscriptionMrr(sub({ quantity: 3 })).amount).toBe(3000);
  });

  it("applies percent and amount coupons", () => {
    expect(subscriptionMrr(sub({ discounts: [{ coupon: { percent_off: 25 } }] })).amount).toBe(750);
    expect(subscriptionMrr(sub({ discounts: [{ source: { coupon: { amount_off: 200 } } }] })).amount).toBe(800);
    // amount_off on a yearly plan is spread across 12 months
    expect(
      subscriptionMrr(sub({ price: { unit_amount: 12000, recurring: { interval: "year", interval_count: 1 } }, discount: { coupon: { amount_off: 1200 } } })).amount,
    ).toBe(900);
    expect(subscriptionMrr(sub({ discounts: ["di_unexpanded"] })).amount).toBe(1000);
  });

  it("skips metered and tiered prices", () => {
    const r = subscriptionMrr(sub({ price: { recurring: { interval: "month", interval_count: 1, usage_type: "metered" } } }));
    expect(r).toEqual({ amount: 0, skipped: 1 });
    expect(subscriptionMrr(sub({ price: { unit_amount: null } })).skipped).toBe(1);
  });
});

describe("attribution and aggregate", () => {
  it("attributes by subscription metadata, price metadata, then product id", () => {
    expect(attributeToProject(sub({ metadata: { app: "beta" } }), list)).toBe("beta");
    expect(attributeToProject(sub({ price: { metadata: { app: "beta" } } }), list)).toBe("beta");
    expect(attributeToProject(sub({ price: { product: "prod_A" } }), list)).toBe("alpha");
    expect(attributeToProject(sub({ metadata: { app: "unknown" } }), list)).toBe("_other");
  });

  it("counts only active/past_due, tracks trials, groups by currency", () => {
    const r = aggregate(
      [
        sub({ metadata: { app: "alpha" } }),
        sub({ status: "past_due", metadata: { app: "alpha" } }),
        sub({ status: "trialing", metadata: { app: "alpha" } }),
        sub({ status: "canceled", metadata: { app: "alpha" } }),
        sub({ currency: "usd", metadata: { app: "beta" } }),
      ],
      list,
    );
    expect(r.activeSubscriptions).toBe(3);
    expect(r.trialing).toBe(1);
    expect(r.byProject.alpha).toEqual({ aud: 2000 });
    expect(r.byProject.beta).toEqual({ usd: 1000 });
    expect(r.total).toEqual({ aud: 2000, usd: 1000 });
  });
});

describe("github summary", () => {
  const run = (id: number, conclusion: string, created: string, name = `wf${id}`) => ({
    workflow_id: id,
    name,
    status: "completed",
    conclusion,
    html_url: `https://github.com/x/y/actions/runs/${id}${created}`,
    created_at: created,
  });

  it("uses the newest run per workflow", () => {
    const r = summariseRuns(
      [run(1, "success", "2026-11-30T02:00:00Z"), run(1, "failure", "2026-11-29T02:00:00Z"), run(2, "success", "2026-11-30T01:00:00Z")],
      "x/y",
    );
    expect(r.level).toBe("good");
  });

  it("reports failing workflows by name", () => {
    const r = summariseRuns([run(1, "failure", "2026-11-30T02:00:00Z", "E2E"), run(2, "success", "2026-11-30T01:00:00Z")], "x/y");
    expect(r.level).toBe("critical");
    expect(r.label).toBe("1 of 2 failing");
    expect(r.detail).toContain("E2E");
  });

  it("is idle with no completed runs", () => {
    expect(summariseRuns([], "x/y").level).toBe("idle");
  });
});

describe("supabase status", () => {
  it("treats a paused database as a problem only for live projects", () => {
    expect(supabaseStatus("ACTIVE_HEALTHY", { stage: "preview" }).level).toBe("good");
    expect(supabaseStatus("INACTIVE", { stage: "preview" }).level).toBe("idle");
    expect(supabaseStatus("INACTIVE", { stage: "live" }).level).toBe("critical");
    expect(supabaseStatus("COMING_UP", { stage: "live" }).level).toBe("warning");
  });
});

describe("overall level", () => {
  it("takes the worst non-idle signal", () => {
    expect(overallLevel([{ level: "idle", label: "" }])).toBe("idle");
    expect(overallLevel([{ level: "good", label: "" }, { level: "idle", label: "" }])).toBe("good");
    expect(overallLevel([{ level: "good", label: "" }, { level: "warning", label: "" }])).toBe("warning");
    expect(overallLevel([{ level: "critical", label: "" }, { level: "warning", label: "" }])).toBe("critical");
  });
});
