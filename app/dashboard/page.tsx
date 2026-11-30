import type { Metadata } from "next";
import { requireOwner } from "@/lib/auth/require-owner";
import { loadDashboard, type ProjectHealth } from "@/lib/health";
import { formatMoney } from "@/lib/format";
import type { MrrByCurrency } from "@/lib/sources/stripe";
import type { Stage } from "@/projects.config";
import { CheckCell, LEVEL_WORD, StatusIcon } from "@/components/status";
import { logout } from "../login/actions";

export const metadata: Metadata = { title: "Dashboard · HQ" };
export const dynamic = "force-dynamic";

const STAGE_LABEL: Record<Stage, string> = {
  live: "Live",
  preview: "Preview",
  building: "Building",
  testflight: "TestFlight",
  parked: "Parked",
};

const SOURCE_NAME: Record<string, string> = {
  vercel: "Vercel",
  github: "GitHub",
  sentry: "Sentry",
  supabase: "Supabase",
  stripe: "Stripe",
};

function moneyList(m: MrrByCurrency, primary: string): string {
  const entries = Object.entries(m).filter(([, v]) => v > 0);
  if (entries.length === 0) return formatMoney(0, primary);
  entries.sort(([a], [b]) => (a === primary ? -1 : b === primary ? 1 : a.localeCompare(b)));
  return entries.map(([cur, v]) => formatMoney(v, cur)).join(" + ");
}

function StatTile({ label, value, note }: { label: string; value: string; note?: string }) {
  return (
    <div className="rounded-xl border border-line bg-surface p-3 sm:p-5">
      <p className="text-xs text-muted sm:text-sm">{label}</p>
      <p className="mt-1 text-2xl font-semibold text-ink sm:text-3xl">{value}</p>
      {note && <p className="mt-1 hidden text-xs text-muted sm:block">{note}</p>}
    </div>
  );
}

function StageBadge({ stage }: { stage: Stage }) {
  return (
    <span className="rounded-full border border-line px-2 py-0.5 text-xs text-muted">
      {STAGE_LABEL[stage]}
    </span>
  );
}

function ProjectCard({ row, primary }: { row: ProjectHealth; primary: string }) {
  const cells = [
    ["Site", row.site],
    ["Deploy", row.deploy],
    ["CI", row.ci],
    ["Errors (24h)", row.errors],
    ["Database", row.database],
  ] as const;
  return (
    <li className="rounded-xl border border-line bg-surface p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <p className="font-semibold text-ink">{row.project.name}</p>
          <p className="mt-0.5 flex items-center gap-1.5 text-sm text-muted">
            <StatusIcon level={row.overall} /> {LEVEL_WORD[row.overall]}
          </p>
        </div>
        <StageBadge stage={row.project.stage} />
      </div>
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-2 text-sm">
        {cells.map(([label, check]) => (
          <div key={label}>
            <dt className="text-xs text-muted">{label}</dt>
            <dd>
              <CheckCell check={check} />
            </dd>
          </div>
        ))}
        <div>
          <dt className="text-xs text-muted">MRR</dt>
          <dd className="tabular text-ink">{moneyList(row.mrr, primary)}</dd>
        </div>
      </dl>
    </li>
  );
}

export default async function DashboardPage() {
  await requireOwner("/dashboard");
  const d = await loadDashboard();
  const primary = d.primaryCurrency;
  const otherCurrencies = Object.entries(d.total).filter(([c, v]) => c !== primary && v > 0);
  const withSignal = d.health.filter((h) => h.overall !== "idle");
  const healthy = withSignal.filter((h) => h.overall === "good").length;
  const attention = d.health.filter((h) => h.overall === "warning" || h.overall === "critical");
  const openIssues = d.health.reduce((n, h) => n + (h.errors.count ?? 0), 0);
  const liveCount = d.health.filter((h) => h.project.stage === "live").length;
  const updated = new Date(d.generatedAt).toLocaleTimeString("en-AU", {
    hour: "numeric",
    minute: "2-digit",
    timeZone: "Australia/Adelaide",
  });

  let mrrNote: string;
  if (!d.mrr.ok) {
    mrrNote = d.mrr.reason === "no-token" ? "Stripe not connected (set STRIPE_API_KEY)" : `Stripe check failed: ${d.mrr.detail ?? ""}`;
  } else {
    mrrNote = `${d.mrr.activeSubscriptions} paying · ${d.mrr.trialing} trialing`;
    if (d.mrr.skippedItems) mrrNote += ` · ${d.mrr.skippedItems} metered items not counted`;
  }

  return (
    <main className="mx-auto max-w-6xl px-4 py-8 sm:px-6">
      <header className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <div>
          <p className="text-sm text-muted">tomgehling.com</p>
          <h1 className="text-2xl font-semibold text-ink">HQ</h1>
        </div>
        <div className="flex items-center gap-3 text-sm">
          <span className="text-muted">Updated {updated}</span>
          <a
            href="/dashboard"
            className="rounded-md border border-line bg-surface px-3 py-1.5 text-ink hover:bg-page"
          >
            Refresh
          </a>
          <form action={logout}>
            <button className="rounded-md border border-line bg-surface px-3 py-1.5 text-ink hover:bg-page">
              Sign out
            </button>
          </form>
        </div>
      </header>

      <section aria-label="Summary" className="mb-8 grid grid-cols-3 gap-3 sm:gap-4 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
        <div className="col-span-3 rounded-xl border border-line bg-surface p-5 lg:col-span-1">
          <p className="flex items-center gap-2 text-sm text-muted">
            Monthly recurring revenue
            {d.mrr.ok && d.mrr.testMode && (
              <span className="rounded-full bg-warning px-2 py-0.5 text-xs font-semibold text-[#0b0b0b]">
                Test mode
              </span>
            )}
          </p>
          <p className="mt-1 text-5xl font-semibold text-ink">{formatMoney(d.total[primary] ?? 0, primary)}</p>
          {otherCurrencies.length > 0 && (
            <p className="mt-1 text-sm text-ink">
              + {otherCurrencies.map(([c, v]) => formatMoney(v, c)).join(" + ")}
            </p>
          )}
          <p className="mt-1 text-xs text-muted">{mrrNote}</p>
        </div>
        <StatTile
          label="Healthy"
          value={`${healthy} of ${withSignal.length}`}
          note={`${d.health.length} projects · ${liveCount} live`}
        />
        <StatTile
          label="Need attention"
          value={String(attention.length)}
          note={attention.length ? attention.map((a) => a.project.name).join(", ") : "All clear"}
        />
        <StatTile label="Open errors (24h)" value={String(openIssues)} note="Unresolved in Sentry" />
      </section>

      <section aria-labelledby="projects-heading">
        <h2 id="projects-heading" className="mb-3 text-lg font-semibold text-ink">
          Projects
        </h2>

        {/* Phones: cards */}
        <ul className="grid gap-3 md:hidden">
          {d.health.map((row) => (
            <ProjectCard key={row.project.slug} row={row} primary={primary} />
          ))}
        </ul>

        {/* Tablet and up: table */}
        <div className="hidden overflow-x-auto rounded-xl border border-line bg-surface md:block">
          <table className="w-full text-left text-sm">
            <thead className="border-b border-line text-xs text-muted">
              <tr>
                <th scope="col" className="px-4 py-3 font-medium">Project</th>
                <th scope="col" className="px-4 py-3 font-medium">Status</th>
                <th scope="col" className="px-4 py-3 font-medium">Site</th>
                <th scope="col" className="px-4 py-3 font-medium">Deploy</th>
                <th scope="col" className="px-4 py-3 font-medium">CI</th>
                <th scope="col" className="px-4 py-3 font-medium">Errors (24h)</th>
                <th scope="col" className="px-4 py-3 font-medium">Database</th>
                <th scope="col" className="px-4 py-3 text-right font-medium">MRR</th>
              </tr>
            </thead>
            <tbody>
              {d.health.map((row) => (
                <tr key={row.project.slug} className="border-b border-line last:border-0">
                  <th scope="row" className="px-4 py-3 font-normal">
                    <span className="block font-semibold text-ink">{row.project.name}</span>
                    <span className="mt-0.5 flex items-center gap-2 text-xs text-muted">
                      <StageBadge stage={row.project.stage} />
                      {row.project.kind}
                    </span>
                  </th>
                  <td className="px-4 py-3">
                    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
                      <StatusIcon level={row.overall} size="md" />
                      {LEVEL_WORD[row.overall]}
                    </span>
                  </td>
                  <td className="px-4 py-3"><CheckCell check={row.site} /></td>
                  <td className="px-4 py-3"><CheckCell check={row.deploy} /></td>
                  <td className="px-4 py-3"><CheckCell check={row.ci} /></td>
                  <td className="px-4 py-3"><CheckCell check={row.errors} /></td>
                  <td className="px-4 py-3"><CheckCell check={row.database} /></td>
                  <td className="tabular px-4 py-3 text-right text-ink">{moneyList(row.mrr, primary)}</td>
                </tr>
              ))}
              {Object.values(d.unattributed).some((v) => v > 0) && (
                <tr>
                  <th scope="row" className="px-4 py-3 font-normal text-muted" colSpan={7}>
                    Not linked to a project (add <code>metadata.app</code> in Stripe)
                  </th>
                  <td className="tabular px-4 py-3 text-right text-ink">{moneyList(d.unattributed, primary)}</td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      <footer className="mt-8 flex flex-wrap gap-x-5 gap-y-2 text-xs text-muted">
        {Object.entries(d.sources).map(([name, on]) => (
          <span key={name} className="inline-flex items-center gap-1.5">
            <StatusIcon level={on ? "good" : "idle"} />
            {SOURCE_NAME[name] ?? name} {on ? "connected" : "not connected"}
          </span>
        ))}
      </footer>
    </main>
  );
}
