// frontend/src/pages/Intakes.tsx
import { useEffect, useMemo, useState } from "react";
import { api, type IntakeSummary, type Stats, type Status } from "../api";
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

export default function Intakes({ stats }: { stats: Stats | null }) {
  const [rows, setRows] = useState<IntakeSummary[] | null>(null);
  const [filter, setFilter] = useState<Status | "all">("all");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.intakes().then(setRows).catch((e) => setError(e.message));
  }, [stats?.total, stats?.pending]);

  const shown = useMemo(() => (rows ?? []).filter((r) => filter === "all" || r.status === filter), [rows, filter]);

  return (
    <>
      <header className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="display display-lg">Intakes</h1>
          <p className="mt-2 max-w-[60ch] text-graphite">
            Each intake turns a sales call into an onboarding plan for the delivery team.
          </p>
        </div>
        <a href="#/new" className="btn btn-primary">New intake</a>
      </header>

      {stats && (
        <section aria-label="Totals" className="mt-8 grid border-t border-l border-rule bg-sheet sm:grid-cols-2 lg:grid-cols-[repeat(4,1fr)_1.4fr]">
          <Figure label="Intakes run" value={String(stats.total)} />
          <Figure label="Awaiting approval" value={String(stats.pending)} attention={stats.pending > 0} />
          <Figure label="Average cost per intake" value={usd(stats.avg_cost_usd)} />
          <Figure label="Average run time" value={stats.avg_latency_ms ? secs(stats.avg_latency_ms) : "—"} />
          <div className="cell sm:col-span-2 lg:col-span-1">
            <div className="cell-label">Last 7 days</div>
            <Week data={stats.last_7_days} />
          </div>
        </section>
      )}

      <section className="mt-10">
        <div className="flex flex-wrap gap-1 border-b border-rule" role="tablist" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button key={f.key} role="tab" aria-selected={filter === f.key} onClick={() => setFilter(f.key)}
                    className={`-mb-px border-b-2 px-3 py-2 text-sm font-medium ${filter === f.key
                      ? "border-blueprint text-ink" : "border-transparent text-graphite hover:text-ink"}`}>
              {f.label}
            </button>
          ))}
        </div>

        {error && <p className="mt-6 text-stop">{error}</p>}
        {rows && rows.length === 0 && <Empty />}
        {rows && rows.length > 0 && shown.length === 0 && (
          <p className="py-10 text-graphite">No intakes with this status.</p>
        )}
        {shown.length > 0 && (
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-graphite">
                <tr className="border-b border-rule">
                  <th className="py-3 pr-4 font-medium">Client</th>
                  <th className="py-3 pr-4 font-medium">Trade</th>
                  <th className="py-3 pr-4 font-medium">Status</th>
                  <th className="py-3 pr-4 font-medium">Model</th>
                  <th className="py-3 pr-4 text-right font-medium">Cost</th>
                  <th className="py-3 pr-4 text-right font-medium">Time</th>
                  <th className="py-3 text-right font-medium">Created</th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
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
        )}
      </section>
    </>
  );
}

function Figure({ label, value, attention = false }: { label: string; value: string; attention?: boolean }) {
  return (
    <div className={`cell ${attention ? "shadow-[inset_0_3px_0_var(--color-amber)]" : ""}`}>
      <div className="cell-label">{label}</div>
      <div className="display mt-1 text-[1.9rem]">{value}</div>
    </div>
  );
}

function Week({ data }: { data: { date: string; count: number }[] }) {
  const max = Math.max(1, ...data.map((d) => d.count));
  return (
    <div className="mt-2 flex h-[46px] items-end gap-1.5" role="img"
         aria-label={data.map((d) => `${d.date}: ${d.count}`).join(", ")}>
      {data.map((d, i) => (
        <div key={d.date} className="flex flex-1 flex-col items-center gap-1">
          <div className={`w-full ${i === data.length - 1 ? "bg-blueprint" : "bg-rule-strong"}`}
               style={{ height: `${Math.max(2, (d.count / max) * 30)}px` }} title={`${d.count} on ${d.date}`} />
          <span className="text-[10px] leading-none text-graphite">
            {new Date(d.date + "T00:00:00Z").toLocaleDateString("en-GB", { weekday: "narrow", timeZone: "UTC" })}
          </span>
        </div>
      ))}
    </div>
  );
}

function Empty() {
  return (
    <div className="mt-6 border border-dashed border-rule-strong bg-sheet px-6 py-12 text-center">
      <h2 className="display display-md">No intakes yet</h2>
      <p className="mx-auto mt-2 max-w-[48ch] text-graphite">
        Paste a sales call transcript, or start from one of the sample calls, to generate the first onboarding plan.
      </p>
      <a href="#/new" className="btn btn-primary mt-6">New intake</a>
    </div>
  );
}
