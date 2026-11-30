import type { Project } from "@/projects.config";
import { sameName } from "../discovery";

/**
 * MRR from Stripe subscriptions. Uses the factory's Stripe account only
 * (a restricted, read-only key in STRIPE_API_KEY); the Weekly Fifty account is never read.
 *
 * Counted: active and past_due subscriptions, licensed (per-seat/flat) prices,
 * normalised to a month, after percent/amount coupons. Trials are counted separately,
 * metered/tiered prices are skipped and reported. No currency conversion.
 */

type Coupon = { percent_off?: number | null; amount_off?: number | null; currency?: string | null };
type Discount = { coupon?: Coupon | string | null; source?: { coupon?: Coupon | string | null } | null };
type Price = {
  id: string;
  product: string | { id: string };
  unit_amount: number | null;
  currency: string;
  recurring: { interval: "day" | "week" | "month" | "year"; interval_count: number; usage_type?: string } | null;
  metadata?: Record<string, string>;
};
export type StripeSubscription = {
  id: string;
  status: string;
  currency: string;
  metadata?: Record<string, string>;
  items: { data: { price: Price; quantity?: number | null }[] };
  discounts?: (Discount | string)[];
  discount?: Discount | null;
};

export type MrrByCurrency = Record<string, number>; // minor units

export type MrrResult =
  | { ok: false; reason: "no-token" | "error"; detail?: string }
  | {
      ok: true;
      testMode: boolean;
      byProject: Record<string, MrrByCurrency>; // includes "_other" for unattributed
      total: MrrByCurrency;
      activeSubscriptions: number;
      trialing: number;
      skippedItems: number;
      truncated: boolean;
    };

const MONTHS_PER_INTERVAL = { day: 12 / 365, week: 12 / 52, month: 1, year: 12 } as const;

/** Monthly value of one subscription in minor units, plus how many items couldn't be valued. */
export function subscriptionMrr(sub: StripeSubscription): { amount: number; skipped: number } {
  let amount = 0;
  let skipped = 0;
  let intervalMonths = 1;
  for (const item of sub.items.data) {
    const { price } = item;
    if (!price.recurring || price.recurring.usage_type === "metered" || price.unit_amount == null) {
      skipped += 1;
      continue;
    }
    const months = MONTHS_PER_INTERVAL[price.recurring.interval] * (price.recurring.interval_count || 1);
    intervalMonths = months;
    amount += (price.unit_amount * (item.quantity ?? 1)) / months;
  }
  for (const coupon of coupons(sub)) {
    if (coupon.percent_off) amount *= 1 - coupon.percent_off / 100;
    else if (coupon.amount_off) amount -= coupon.amount_off / intervalMonths;
  }
  return { amount: Math.max(0, Math.round(amount)), skipped };
}

function coupons(sub: StripeSubscription): Coupon[] {
  const list: (Discount | string)[] = [...(sub.discounts ?? []), ...(sub.discount ? [sub.discount] : [])];
  const out: Coupon[] = [];
  for (const d of list) {
    if (typeof d === "string") continue; // not expanded
    const c = d.coupon ?? d.source?.coupon;
    if (c && typeof c === "object") out.push(c);
  }
  return out;
}

type Attributable = Pick<Project, "slug" | "stripeProductIds">;

/** Subscription metadata.app → price metadata.app → the project that owns the product. */
export function attributeToProject(sub: StripeSubscription, list: Attributable[]): string {
  const byApp = (app?: string) => (app ? list.find((p) => p.slug === app.toLowerCase() || sameName(app, p.slug)) : undefined);
  const fromSub = byApp(sub.metadata?.app);
  if (fromSub) return fromSub.slug;
  for (const { price } of sub.items.data) {
    const fromPrice = byApp(price.metadata?.app);
    if (fromPrice) return fromPrice.slug;
    const productId = typeof price.product === "string" ? price.product : price.product.id;
    const match = list.find((p) => p.stripeProductIds.includes(productId));
    if (match) return match.slug;
  }
  return "_other";
}

export function aggregate(subs: StripeSubscription[], list: Attributable[]) {
  const byProject: Record<string, MrrByCurrency> = {};
  const total: MrrByCurrency = {};
  let activeSubscriptions = 0;
  let trialing = 0;
  let skippedItems = 0;
  for (const sub of subs) {
    if (sub.status === "trialing") {
      trialing += 1;
      continue;
    }
    if (sub.status !== "active" && sub.status !== "past_due") continue;
    activeSubscriptions += 1;
    const { amount, skipped } = subscriptionMrr(sub);
    skippedItems += skipped;
    const cur = sub.currency.toLowerCase();
    const slug = attributeToProject(sub, list);
    byProject[slug] ??= {};
    byProject[slug][cur] = (byProject[slug][cur] ?? 0) + amount;
    total[cur] = (total[cur] ?? 0) + amount;
  }
  return { byProject, total, activeSubscriptions, trialing, skippedItems };
}

export async function fetchMrr(list: Attributable[]): Promise<MrrResult> {
  const key = process.env.STRIPE_API_KEY;
  if (!key) return { ok: false, reason: "no-token" };
  const subs: StripeSubscription[] = [];
  let startingAfter: string | undefined;
  let truncated = false;
  try {
    for (let page = 0; page < 20; page++) {
      const qs = new URLSearchParams({ limit: "100" });
      qs.append("expand[]", "data.discounts");
      if (startingAfter) qs.set("starting_after", startingAfter);
      const res = await fetch(`https://api.stripe.com/v1/subscriptions?${qs}`, {
        headers: { Authorization: `Bearer ${key}` },
        signal: AbortSignal.timeout(10_000),
        next: { revalidate: 300 },
      });
      if (!res.ok) throw new Error(`HTTP ${res.status}: ${(await res.text()).slice(0, 160)}`);
      const body = (await res.json()) as { data: StripeSubscription[]; has_more: boolean };
      subs.push(...body.data);
      if (!body.has_more || body.data.length === 0) break;
      startingAfter = body.data[body.data.length - 1].id;
      if (page === 19) truncated = true;
    }
  } catch (err) {
    return { ok: false, reason: "error", detail: err instanceof Error ? err.message : String(err) };
  }
  return {
    ok: true,
    testMode: /^(sk|rk)_test_/.test(key),
    truncated,
    ...aggregate(subs, list),
  };
}
