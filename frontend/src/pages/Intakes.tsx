// frontend/src/pages/Intakes.tsx — overview: pipeline, decision queue, spend, activity, all intakes
import { useCallback, useEffect, useMemo, useState } from "react";
import { api, type ActivityEvent, type IntakeSummary, type Overview, type QueueItem, type Stats, type Status } from "../api";
import { StatusTag } from "../components/Tags";
import { secs, shortModel, usd, when } from "../format";
import { go } from "../router";

const FILTERS: { key: Status | "all"; label: string }[] = [
  { key: "all", label: "All" },
  { key: "pending", label: "Awaiting approval" },
  { key: "approved", label: "Approved" },
  { key: "rejected", label: "Rejected" },
  { key: "failed", label: "Failed" },
];

export default function Intakes({ stats, onChange }: { stats: Stats | null; onChange: () => void }) {
  const [rows, setRows] = useState<IntakeSummary[] | null>(null);
  const [ov, setOv] = useState<Overview | null>(null);
  const [events, setEvents] = useState<ActivityEvent[]>([]);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.intakes().then(setRows).catch((e) => setError(e.message));
    api.overview().then(setOv).catch(() => {});
    api.activity().then((a) => setEvents(a.slice(0, 6))).catch(() => {});
  }, []);

  useEffect(load, [load, stats?.total, stats?.pending, stats?.approved, stats?.rejected]);

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.status === filter), [rows, filter]);
  const today = new Date().toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long" });

  const decided = () => { load(); onChange(); };

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <p className="text-sm text-graphite">{today}</p>
          <h1 className="display display-lg mt-1">Overview</h1>
        </div>
        <a href="#/new" className="btn btn-primary">New intake</a>
      </header>

      {rows && rows.length === 0 ? <Empty /> : (
        <>
          {stats && <Pipeline stats={stats} />}

          <div className="mt-8 grid gap-8 xl:grid-cols-[minmax(0,1fr)_340px]">
            <Queue items={ov?.queue ?? null} pending={stats?.pending ?? 0} onDecided={decided} />
            <div className="space-y-8">
              {stats && ov && <Spend stats={stats} days={ov.days} />}
              <Recent events={events} />
            </div>
          </div>

          <section className="mt-12">
            <h2 className="display display-md">All intakes</h2>
            <div className="mt-3 flex flex-wrap gap-1 border-b border-rule" role="tablist" aria-label="Filter by status">
              {FILTERS.map((f) => (
                <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
                        className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${filter === f.key
                          ? "border-blueprint text-ink" : "border-transparent text-graphite hover:text-ink"}`}>
                  {f.label}
                </button>
              ))}
            </div>
            {error && <p className="mt-6 text-stop">{error}</p>}
            {rows && rows.length > 0 && shown.length === 0 && <p className="py-10 text-graphite">No intakes with this status.</p>}
            {shown.length > 0 && <Table rows={shown} />}
          </section>
        </>
      )}
    </>
  );
}

/* Pipeline: every intake as one segmented bar — the page's signature element */
function Pipeline({ stats }: { stats: Stats }) {
  const done = stats.approved + stats.rejected;
  const rate = done ? Math.round((stats.approved / done) * 100) : null;
  const segs = [
    { key: "approved", label: "Approved", n: stats.approved, bar: "bg-go" },
    { key: "pending", label: "Awaiting approval", n: stats.pending, bar: "bg-amber" },
    { key: "rejected", label: "Rejected", n: stats.rejected, bar: "bg-stop" },
    { key: "failed", label: "Failed", n: stats.failed, bar: "bg-rule-strong" },
  ];
  const total = Math.max(1, segs.reduce((a, s) => a + s.n, 0));

  return (
    <section aria-label="Pipeline" className="mt-8 border-2 border-ink bg-sheet">
      <div className="grid md:grid-cols-[220px_1fr]">
        <div className="border-b border-rule px-6 py-5 md:border-b-0 md:border-r">
          <div className="text-sm text-graphite">Intakes run</div>
          <div className="display mt-1 text-[4.2rem] leading-none">{stats.total}</div>
          <div className="mt-2 text-sm text-graphite">
            {rate === null ? "No decisions yet" : `${rate}% approved of ${done} decided`}
          </div>
        </div>
        <div className="px-6 py-5">
          <div className="flex h-5 w-full gap-[3px]" role="img"
               aria-label={segs.map((s) => `${s.label}: ${s.n}`).join(", ")}>
            {segs.filter((s) => s.n > 0).map((s) => (
              <div key={s.key} className={`${s.bar} h-full transition-[flex-grow] duration-500`} style={{ flexGrow: s.n }}
                   title={`${s.label}: ${s.n}`} />
            ))}
          </div>
          <dl className="mt-4 grid grid-cols-2 gap-y-3 sm:grid-cols-4">
            {segs.map((s) => (
              <div key={s.key} className="flex items-start gap-2.5">
                <span aria-hidden className={`mt-1.5 h-2.5 w-2.5 shrink-0 ${s.bar}`} />
                <div>
                  <dt className="text-sm text-graphite">{s.label}</dt>
                  <dd className="text-lg font-semibold leading-tight">
                    {s.n}<span className="ml-1.5 text-sm font-normal text-graphite">{Math.round((s.n / total) * 100)}%</span>
                  </dd>
                </div>
              </div>
            ))}
          </dl>
          <div className="mt-4 flex flex-wrap gap-x-8 gap-y-1 border-t border-dashed border-rule pt-3 text-sm">
            <span><span className="text-graphite">Average cost </span><span className="font-semibold">{usd(stats.avg_cost_usd)}</span></span>
            <span><span className="text-graphite">Average run time </span><span className="font-semibold">{stats.avg_latency_ms ? secs(stats.avg_latency_ms) : "—"}</span></span>
            <span><span className="text-graphite">Total spend </span><span className="font-semibold">{usd(stats.spend_total_usd)}</span></span>
          </div>
        </div>
      </div>
    </section>
  );
}

function Queue({ items, pending, onDecided }: { items: QueueItem[] | null; pending: number; onDecided: () => void }) {
  return (
    <section>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="display display-md">Waiting for your decision</h2>
        {pending > 0 && <span className="text-sm text-graphite">{pending} plan{pending === 1 ? "" : "s"}</span>}
      </div>
      {items && items.length === 0 && (
        <div className="mt-4 border border-dashed border-rule-strong bg-sheet px-5 py-8 text-center text-graphite">
          Nothing to review. New plans appear here as soon as they're generated.
        </div>
      )}
      <ul className="mt-4 space-y-3">
        {(items ?? []).map((q) => <QueueRow key={q.id} q={q} onDecided={onDecided} />)}
      </ul>
    </section>
  );
}

function QueueRow({ q, onDecided }: { q: QueueItem; onDecided: () => void }) {
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const decide = async (d: "approved" | "rejected") => {
    setBusy(d); setErr(null);
    try { await api.decide(q.id, d); onDecided(); }
    catch (e) { setErr((e as Error).message); setBusy(null); }
  };
  return (
    <li className="border border-rule bg-sheet shadow-[inset_4px_0_0_var(--color-amber)]">
      <div className="px-5 pb-4 pl-6 pt-4">
        <div className="flex flex-wrap items-start justify-between gap-x-4 gap-y-1">
          <a href={`#/intakes/${q.id}`} className="group min-w-0">
            <h3 className="display display-sm group-hover:text-blueprint">{q.business_name}</h3>
            <p className="text-sm text-graphite">{[q.trade, q.location].filter(Boolean).join(", ")}</p>
          </a>
          <span className="text-sm text-graphite">{when(q.created_at)}</span>
        </div>
        <p className="mt-2 line-clamp-2 max-w-[78ch] text-[14px] leading-relaxed">{q.summary}</p>
        <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
          <ul className="flex flex-wrap gap-x-5 gap-y-1 text-[13px]">
            <Flag tone={q.critical_access ? "stop" : "muted"}>{q.critical_access} critical access of {q.access_items}</Flag>
            <Flag tone={q.high_risks ? "stop" : "muted"}>{q.high_risks} high risk{q.high_risks === 1 ? "" : "s"}</Flag>
            {q.setup_days != null && <Flag tone="muted">{q.setup_days} days setup</Flag>}
            <Flag tone="muted">{usd(q.cost_usd)}</Flag>
          </ul>
          <div className="flex gap-2">
            <a href={`#/intakes/${q.id}`} className="btn btn-line h-8 px-3 text-[13px]">Open</a>
            <button className="btn btn-stop h-8 px-3 text-[13px]" disabled={!!busy} onClick={() => decide("rejected")}>
              {busy === "rejected" ? "Rejecting…" : "Reject"}
            </button>
            <button className="btn btn-go h-8 px-3 text-[13px]" disabled={!!busy} onClick={() => decide("approved")}>
              {busy === "approved" ? "Approving…" : "Approve"}
            </button>
          </div>
        </div>
        {err && <p role="alert" className="mt-2 text-sm text-stop">{err}</p>}
      </div>
    </li>
  );
}

function Flag({ tone, children }: { tone: "stop" | "muted"; children: React.ReactNode }) {
  return (
    <li className="flex items-center gap-1.5">
      <span aria-hidden className={`h-1.5 w-1.5 ${tone === "stop" ? "bg-stop" : "bg-rule-strong"}`} />
      <span className={tone === "stop" ? "font-medium text-ink" : "text-graphite"}>{children}</span>
    </li>
  );
}

function Spend({ stats, days }: { stats: Stats; days: Overview["days"] }) {
  const pct = stats.spend_cap_usd ? Math.min(100, (stats.spend_today_usd / stats.spend_cap_usd) * 100) : 0;
  const max = Math.max(...days.map((d) => d.cost_usd), 0.000001);
  return (
    <section className="border border-rule bg-sheet">
      <div className="px-5 pt-4">
        <h2 className="text-sm font-semibold">API spend</h2>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="display text-[2.2rem] leading-none">{usd(stats.spend_today_usd, 3)}</span>
          <span className="text-sm text-graphite">today of {usd(stats.spend_cap_usd, 2)}</span>
        </div>
        <div className="relative mt-3 h-2 bg-paper" role="meter" aria-valuemin={0} aria-valuemax={stats.spend_cap_usd}
             aria-valuenow={stats.spend_today_usd} aria-label="Spend today">
          <div className={`h-full ${pct >= 80 ? "bg-stop" : "bg-amber"}`}
               style={{ width: stats.spend_today_usd > 0 ? `max(3px, ${pct}%)` : 0 }} />
        </div>
        <p className="mt-2 text-xs text-graphite">
          Room for about {stats.avg_cost_usd > 0 ? Math.floor((stats.spend_cap_usd - stats.spend_today_usd) / stats.avg_cost_usd).toLocaleString() : "—"} more intakes today
        </p>
      </div>
      <div className="mt-4 border-t border-rule px-5 pb-4 pt-3">
        <div className="text-xs text-graphite">Cost per day, last 7 days</div>
        <div className="mt-2 flex h-[64px] items-end gap-2">
          {days.map((d, i) => (
            <div key={d.date} className="flex flex-1 flex-col items-center gap-1"
                 title={`${d.date}: ${usd(d.cost_usd)} across ${d.count} intake${d.count === 1 ? "" : "s"}`}>
              <div className={`w-full ${i === days.length - 1 ? "bg-blueprint" : "bg-rule-strong"}`}
                   style={{ height: `${Math.max(2, (d.cost_usd / max) * 44)}px` }} />
              <span className="text-[10px] leading-none text-graphite">
                {new Date(d.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}
              </span>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}

const KIND: Record<string, { label: string; dot: string }> = {
  "intake.created": { label: "Plan generated", dot: "bg-blueprint" },
  "intake.failed": { label: "Run failed", dot: "bg-stop" },
  "slack.posted": { label: "Sent to Slack", dot: "bg-amber" },
  "slack.error": { label: "Slack error", dot: "bg-stop" },
  decision: { label: "Decision", dot: "bg-go" },
  "guard.blocked": { label: "Blocked by limit", dot: "bg-graphite" },
  "n8n.notified": { label: "Sent to n8n", dot: "bg-blueprint" },
  "n8n.error": { label: "n8n error", dot: "bg-stop" },
};

function Recent({ events }: { events: ActivityEvent[] }) {
  return (
    <section>
      <div className="flex items-baseline justify-between">
        <h2 className="text-sm font-semibold">Recent activity</h2>
        <a href="#/activity" className="link text-sm">All activity</a>
      </div>
      {events.length === 0 && <p className="mt-3 text-sm text-graphite">No activity yet.</p>}
      <ol className="mt-3 border-l border-rule-strong">
        {events.map((e) => {
          const k = KIND[e.kind] ?? { label: e.kind, dot: "bg-graphite" };
          return (
            <li key={e.id} className="relative pb-3.5 pl-4">
              <span aria-hidden className={`absolute -left-[4px] top-[7px] h-[7px] w-[7px] ${k.dot}`} />
              <div className="flex justify-between gap-3 text-sm">
                <span className="font-medium">{k.label}</span>
                <span className="shrink-0 text-xs text-graphite">{when(e.created_at)}</span>
              </div>
              <p className="truncate text-[13px] text-graphite" title={e.message}>{e.message}</p>
            </li>
          );
        })}
      </ol>
    </section>
  );
}

function Table({ rows }: { rows: IntakeSummary[] }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[760px] text-left text-sm">
        <thead className="text-xs text-graphite">
          <tr className="border-b border-rule">
            <th className="py-3 pl-3 pr-4 font-medium">Client</th>
            <th className="py-3 pr-4 font-medium">Trade</th>
            <th className="py-3 pr-4 font-medium">Status</th>
            <th className="py-3 pr-4 font-medium">Model</th>
            <th className="py-3 pr-4 text-right font-medium">Cost</th>
            <th className="py-3 pr-4 text-right font-medium">Time</th>
            <th className="py-3 pr-3 text-right font-medium">Created</th>
          </tr>
        </thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.id} onClick={() => go(`/intakes/${r.id}`)}
                className="cursor-pointer border-b border-rule bg-sheet hover:bg-blueprint-tint">
              <td className="py-3 pl-3 pr-4">
                <a href={`#/intakes/${r.id}`} className="font-semibold" onClick={(e) => e.stopPropagation()}>
                  {r.business_name ?? "Unprocessed transcript"}
                </a>
                <div className="text-xs text-graphite">{r.location ?? r.id}</div>
              </td>
              <td className="py-3 pr-4">{r.trade ?? "—"}</td>
              <td className="py-3 pr-4"><StatusTag status={r.status} /></td>
              <td className="py-3 pr-4 text-graphite">{shortModel(r.model)}</td>
              <td className="py-3 pr-4 text-right">{usd(r.cost_usd)}</td>
              <td className="py-3 pr-4 text-right">{r.latency_ms ? secs(r.latency_ms) : "—"}</td>
              <td className="py-3 pr-3 text-right text-graphite">{when(r.created_at)}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function Empty() {
  return (
    <div className="mt-8 border border-dashed border-rule-strong bg-sheet px-6 py-14 text-center">
      <h2 className="display display-md">No intakes yet</h2>
      <p className="mx-auto mt-2 max-w-[48ch] text-graphite">
        Paste a sales call transcript, or start from one of the sample calls, to generate the first onboarding plan.
      </p>
      <a href="#/new" className="btn btn-primary mt-6">New intake</a>
    </div>
  );
}
