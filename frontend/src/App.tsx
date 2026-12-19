// frontend/src/App.tsx
import { useCallback, useEffect, useState } from "react";
import { api, type Health, type Stats } from "./api";
import { useRoute } from "./router";
import Intakes from "./pages/Intakes";
import NewIntake from "./pages/NewIntake";
import IntakeView from "./pages/IntakeView";
import Activity from "./pages/Activity";

const NAV = [
  { href: "#/", label: "Overview", match: ["intakes", "intake"] },
  { href: "#/new", label: "New intake", match: ["new"] },
  { href: "#/activity", label: "Activity", match: ["activity"] },
];

export default function App() {
  const route = useRoute();
  const [health, setHealth] = useState<Health | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = useCallback(() => {
    api.stats().then((s) => { setStats(s); setOffline(false); }).catch(() => setOffline(true));
  }, []);

  useEffect(() => {
    api.health().then(setHealth).catch(() => setOffline(true));
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, [refresh]);

  useEffect(refresh, [route, refresh]);

  const pending = stats?.pending ?? 0;

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[240px_1fr]">
      <aside className="bg-ink text-white lg:sticky lg:top-0 lg:flex lg:h-screen lg:flex-col">
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 lg:block lg:px-6 lg:py-7">
          <a href="#/" className="flex items-center gap-3">
            <span aria-hidden className="grid h-8 w-8 place-items-center bg-blueprint">
              <span className="h-[18px] w-[18px] border-[3px] border-amber" />
            </span>
            <span className="display display-sm hidden whitespace-nowrap sm:inline">Intake Agent</span>
          </a>
          <nav className="flex gap-1 lg:mt-10 lg:flex-col lg:gap-0.5" aria-label="Main">
            {NAV.map((n) => {
              const active = n.match.includes(route.name);
              return (
                <a key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                   className={`flex items-center justify-between gap-3 whitespace-nowrap px-2.5 py-2 text-sm font-medium sm:px-3 lg:border-l-2 lg:py-2.5 ${active
                     ? "text-white lg:border-amber lg:bg-white/[0.06]"
                     : "text-white/60 hover:text-white lg:border-transparent"}`}>
                  {n.label}
                  {n.label === "Overview" && pending > 0 && (
                    <span className="hidden min-w-5 bg-amber px-1.5 text-center text-xs font-semibold text-ink lg:inline-block"
                          aria-label={`${pending} awaiting approval`}>{pending}</span>
                  )}
                </a>
              );
            })}
          </nav>
        </div>

        {health && (
          <div className="mt-auto hidden px-6 pb-6 lg:block">
            <div className="border-t border-white/10 pt-4 text-xs">
              <div className="mb-3 flex items-center gap-2 text-white/80">
                <span aria-hidden className={`h-2 w-2 ${offline ? "bg-stop" : "bg-go"}`} />
                {offline ? "API offline" : "All systems running"}
              </div>
              <dl className="space-y-1.5 text-white/50">
                <Row k="Model" v={health.model.split("/").pop() ?? health.model} />
                <Row k="Database" v={health.database === "postgres" ? "Postgres" : "SQLite"} />
                <Row k="Slack approvals" v={health.slack_enabled ? "On" : "Off"} />
                <Row k="Limit" v={`${health.rate_limit_per_hour} runs / hour`} />
              </dl>
            </div>
          </div>
        )}
      </aside>

      <main className="min-w-0 px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-10">
        <div className="mx-auto max-w-[1180px]">
          {offline && (
            <div role="alert" className="mb-6 border border-stop bg-stop-tint px-4 py-3 text-sm text-stop">
              The API isn't responding. Intakes can't run until the backend is back online.
            </div>
          )}
          {health && !health.llm_configured && (
            <div className="mb-6 border border-amber bg-amber-tint px-4 py-3 text-sm">
              No OpenRouter key is set on the server, so new intakes will fail. Add it to the server's env file.
            </div>
          )}
          {route.name === "intakes" && <Intakes stats={stats} onChange={refresh} />}
          {route.name === "new" && <NewIntake health={health} onDone={refresh} />}
          {route.name === "intake" && <IntakeView id={route.id} onChange={refresh} />}
          {route.name === "activity" && <Activity />}
        </div>
      </main>
    </div>
  );
}

function Row({ k, v }: { k: string; v: string }) {
  return (
    <div className="flex justify-between gap-3">
      <dt>{k}</dt>
      <dd className="truncate text-right font-medium text-white/85">{v}</dd>
    </div>
  );
}
