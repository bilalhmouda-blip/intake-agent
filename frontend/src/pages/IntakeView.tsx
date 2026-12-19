// frontend/src/pages/IntakeView.tsx
import { useEffect, useState } from "react";
import { api, ApiError, type IntakeDetail, type Plan } from "../api";
import { FeasibilityTag, PriorityTag, SeverityBar, StatusTag } from "../components/Tags";
import { secs, shortModel, stamp, usd } from "../format";

const SEV_ORDER = { high: 0, medium: 1, low: 2 } as const;
const PRI_ORDER = { critical: 0, high: 1, normal: 2 } as const;

export default function IntakeView({ id, onChange }: { id: string; onChange: () => void }) {
  const [it, setIt] = useState<IntakeDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<"approved" | "rejected" | null>(null);

  useEffect(() => {
    setIt(null);
    setError(null);
    api.intake(id).then(setIt).catch((e) => setError(e.message));
  }, [id]);

  // Pick up decisions made in Slack while the page is open.
  useEffect(() => {
    if (it?.status !== "pending") return;
    const t = setInterval(() => api.intake(id).then((n) => { if (n.status !== "pending") { setIt(n); onChange(); } }).catch(() => {}), 5000);
    return () => clearInterval(t);
  }, [id, it?.status, onChange]);

  const decide = async (d: "approved" | "rejected") => {
    setBusy(d);
    try { setIt(await api.decide(id, d)); onChange(); }
    catch (e) { setError(e instanceof ApiError ? e.message : "The decision couldn't be saved."); }
    finally { setBusy(null); }
  };

  if (error && !it) return <p className="text-stop">{error}</p>;
  if (!it) return <p className="text-graphite">Loading intake…</p>;

  const p = it.plan;

  return (
    <article>
      <a href="#/" className="text-sm text-graphite hover:text-ink">Overview</a>
      <header className="mt-2 flex flex-wrap items-start justify-between gap-5">
        <div>
          <h1 className="display display-lg">{p?.client.business_name ?? "Failed intake"}</h1>
          <div className="mt-3 flex flex-wrap items-center gap-3 text-sm text-graphite">
            <StatusTag status={it.status} />
            {it.decided_by && it.decided_at && <span>by {it.decided_by}, {stamp(it.decided_at)}</span>}
            {it.slack_posted && it.status === "pending" && <span>Approval request sent to Slack</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {p && <a className="btn btn-line" href={api.exportUrl(it.id)}>Download access guide</a>}
          {it.status === "pending" && (
            <>
              <button className="btn btn-stop" disabled={!!busy} onClick={() => decide("rejected")}>
                {busy === "rejected" ? "Rejecting…" : "Reject"}
              </button>
              <button className="btn btn-go" disabled={!!busy} onClick={() => decide("approved")}>
                {busy === "approved" ? "Approving…" : "Approve plan"}
              </button>
            </>
          )}
        </div>
      </header>

      {error && <p role="alert" className="mt-4 text-sm text-stop">{error}</p>}
      {it.error && (
        <div className="mt-6 border-l-4 border-stop bg-stop-tint px-4 py-3 text-sm">{it.error}</div>
      )}

      {p && (
        <>
          <TitleBlock it={it} p={p} />

          <section className="mt-10 grid gap-8 lg:grid-cols-[minmax(0,70ch)_1fr]">
            <div>
              <h2 className="display display-md">Summary</h2>
              <p className="mt-3 text-[16px] leading-relaxed">{p.summary}</p>
              {p.client.current_marketing && (
                <p className="mt-4 text-graphite"><span className="font-semibold text-ink">Today: </span>{p.client.current_marketing}</p>
              )}
            </div>
            <div>
              <h2 className="display display-md">Client goals</h2>
              <ul className="mt-3 space-y-2">
                {p.client.goals.map((g) => (
                  <li key={g} className="flex gap-3"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 bg-amber" />{g}</li>
                ))}
              </ul>
            </div>
          </section>

          <Funnel steps={p.funnel} />

          <section className="mt-12 grid gap-10 xl:grid-cols-[1.25fr_1fr]">
            <div className="space-y-10">
              <Access items={p.access_checklist} />
              <div>
                <h2 className="display display-md">Questions for the client</h2>
                <ul className="mt-3 space-y-2.5">
                  {p.open_questions.map((q) => (
                    <li key={q} className="border-l-2 border-amber pl-3">{q}</li>
                  ))}
                </ul>
              </div>
            </div>
            <Risks risks={p.risks} />
          </section>

          <Integrations items={p.integrations} />
        </>
      )}
    </article>
  );
}

function TitleBlock({ it, p }: { it: IntakeDetail; p: Plan }) {
  const c = p.client;
  const facts: [string, string | null][] = [
    ["Trade", c.trade], ["Location", c.location], ["Service area", c.service_area], ["Team", c.team_size],
    ["Monthly ad budget", c.monthly_ad_budget], ["Timeline", c.timeline], ["Decision maker", c.decision_maker],
    ["Setup estimate", `${p.estimated_setup_days} days`],
  ];
  const run: [string, string][] = [
    ["Model", shortModel(it.model)], ["Tokens", `${it.prompt_tokens.toLocaleString()} in, ${it.completion_tokens.toLocaleString()} out`],
    ["Cost", usd(it.cost_usd)], ["Run time", secs(it.latency_ms)], ["Intake", it.id], ["Created", stamp(it.created_at)],
  ];
  return (
    <section aria-label="Client facts" className="mt-8 border-2 border-ink bg-sheet">
      <dl className="grid grid-cols-2 border-l border-t border-rule md:grid-cols-4" style={{ marginLeft: -1, marginTop: -1 }}>
        {facts.map(([k, v]) => (
          <div key={k} className="cell">
            <dt className="cell-label">{k}</dt>
            <dd className={`cell-value ${v ? "" : "font-normal text-graphite"}`}>{v ?? "Not stated"}</dd>
          </div>
        ))}
      </dl>
      <dl className="grid grid-cols-2 bg-paper text-sm sm:grid-cols-3 lg:grid-cols-6">
        {run.map(([k, v]) => (
          <div key={k} className="border-r border-rule px-3.5 py-2 last:border-r-0">
            <dt className="text-xs text-graphite">{k}</dt>
            <dd className="truncate font-medium" title={v}>{v}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}

function Funnel({ steps }: { steps: Plan["funnel"] }) {
  return (
    <section className="mt-12">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="display display-md">Funnel to build</h2>
        <span className="text-sm text-graphite">{steps.length} steps, first ad to review</span>
      </div>
      <ol className="mt-4 grid grid-cols-1 border-l border-t border-rule sm:grid-cols-2 lg:grid-cols-4">
        {steps.map((s, i) => (
          <li key={i} className="relative border-b border-r border-rule bg-sheet px-4 pb-5 pt-4">
            <div className="flex items-center gap-3">
              <span className="display text-[2.4rem] leading-none text-blueprint">{i + 1}</span>
              {i < steps.length - 1 && <span aria-hidden className="h-px flex-1 bg-rule-strong" />}
            </div>
            <h3 className="mt-3 font-semibold leading-snug">{s.stage}</h3>
            <div className="text-sm text-blueprint">{s.tool}</div>
            <p className="mt-2 text-sm text-graphite">{s.description}</p>
            <p className="mt-3 border-t border-dashed border-rule pt-2 text-xs">
              <span className="text-graphite">Track: </span><span className="font-medium">{s.kpi}</span>
            </p>
          </li>
        ))}
      </ol>
    </section>
  );
}

function Access({ items }: { items: Plan["access_checklist"] }) {
  const sorted = [...items].sort((a, b) => PRI_ORDER[a.priority] - PRI_ORDER[b.priority]);
  return (
    <div>
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="display display-md">Access to request</h2>
        <span className="text-sm text-graphite">{items.length} items, no passwords</span>
      </div>
      <ul className="mt-4 border-t border-rule">
        {sorted.map((a) => (
          <li key={a.platform + a.access_level} className="border-b border-rule bg-sheet">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 hover:bg-blueprint-tint">
                <span aria-hidden className="text-graphite transition-transform group-open:rotate-90">›</span>
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{a.platform}</span>
                  <span className="block text-sm text-graphite">{a.access_level}</span>
                </span>
                <PriorityTag p={a.priority} />
              </summary>
              <div className="border-t border-dashed border-rule px-4 pb-4 pl-10 pt-3 text-sm">
                <p className="text-graphite">{a.reason}</p>
                <ol className="mt-3 list-decimal space-y-1 pl-5">
                  {a.how_to_grant.map((s, i) => <li key={i}>{s}</li>)}
                </ol>
              </div>
            </details>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Risks({ risks }: { risks: Plan["risks"] }) {
  const sorted = [...risks].sort((a, b) => SEV_ORDER[a.severity] - SEV_ORDER[b.severity]);
  return (
    <div>
      <h2 className="display display-md">Risks</h2>
      <ul className="mt-4 space-y-4">
        {sorted.map((r) => (
          <li key={r.title} className="border-b border-rule pb-4 last:border-b-0">
            <div className="flex items-start justify-between gap-3">
              <h3 className="font-semibold">{r.title}</h3>
              <SeverityBar s={r.severity} />
            </div>
            <p className="mt-1 text-sm text-graphite">{r.detail}</p>
            <p className="mt-2 text-sm"><span className="font-medium">Mitigation: </span>{r.mitigation}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Integrations({ items }: { items: Plan["integrations"] }) {
  return (
    <section className="mt-12">
      <h2 className="display display-md">Integrations and feasibility</h2>
      <div className="mt-4 overflow-x-auto">
        <table className="w-full min-w-[640px] text-left text-sm">
          <thead className="text-xs text-graphite">
            <tr className="border-b border-rule">
              <th className="py-2.5 pr-4 font-medium">System</th>
              <th className="py-2.5 pr-4 font-medium">Purpose</th>
              <th className="py-2.5 pr-4 font-medium">Verdict</th>
              <th className="py-2.5 font-medium">Notes</th>
            </tr>
          </thead>
          <tbody>
            {items.map((x) => (
              <tr key={x.name} className="border-b border-rule bg-sheet align-top">
                <td className="py-3 pl-3 pr-4 font-semibold">{x.name}</td>
                <td className="py-3 pr-4">{x.purpose}</td>
                <td className="whitespace-nowrap py-3 pr-4"><FeasibilityTag f={x.feasibility} /></td>
                <td className="py-3 pr-3 text-graphite">{x.notes}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
