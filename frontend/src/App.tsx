// frontend/src/App.tsx
import { useEffect, useState } from "react";
import { api, type Health, type Stats } from "./api";
import { useRoute } from "./router";
import SpendMeter from "./components/SpendMeter";
import Intakes from "./pages/Intakes";
import NewIntake from "./pages/NewIntake";
import IntakeView from "./pages/IntakeView";
import Activity from "./pages/Activity";

const NAV = [
  { href: "#/new", label: "New intake", match: ["new"] },
  { href: "#/", label: "Intakes", match: ["intakes", "intake"] },
  { href: "#/activity", label: "Activity", match: ["activity"] },
];

export default function App() {
  const route = useRoute();
  const [health, setHealth] = useState<Health | null>(null);
  const [stats, setStats] = useState<Stats | null>(null);
  const [offline, setOffline] = useState(false);

  const refresh = () => {
    api.stats().then((s) => { setStats(s); setOffline(false); }).catch(() => setOffline(true));
  };

  useEffect(() => {
    api.health().then(setHealth).catch(() => setOffline(true));
    refresh();
    const t = setInterval(refresh, 15000);
    return () => clearInterval(t);
  }, []);

  useEffect(refresh, [route]);

  return (
    <div className="min-h-screen lg:grid lg:grid-cols-[232px_1fr]">
      <aside className="border-b border-rule bg-sheet lg:sticky lg:top-0 lg:h-screen lg:border-r lg:border-b-0">
        <div className="flex items-center justify-between gap-4 px-5 py-4 lg:block lg:py-6">
          <a href="#/" className="flex items-center gap-3">
            <span aria-hidden className="grid h-8 w-8 place-items-center bg-blueprint">
              <span className="h-[18px] w-[18px] border-[3px] border-amber" />
            </span>
            <span className="display display-sm whitespace-nowrap">Intake Agent</span>
          </a>
          <nav className="flex gap-1 lg:mt-8 lg:flex-col" aria-label="Main">
            {NAV.map((n) => {
              const active = n.match.includes(route.name);
              return (
                <a key={n.href} href={n.href} aria-current={active ? "page" : undefined}
                   className={`whitespace-nowrap px-2 py-2 text-sm font-medium sm:px-3 lg:border-l-2 ${active
                     ? "text-ink lg:border-amber lg:bg-paper"
                     : "text-graphite hover:text-ink lg:border-transparent"}`}>
                  {n.label}
                </a>
              );
            })}
          </nav>
        </div>
        <div className="hidden px-5 lg:absolute lg:bottom-6 lg:block lg:w-full">
          {stats && <SpendMeter spent={stats.spend_today_usd} cap={stats.spend_cap_usd} />}
          {health && (
            <dl className="mt-5 space-y-1.5 border-t border-rule pt-4 text-xs text-graphite">
              <Row k="Model" v={health.model.split("/").pop() ?? health.model} />
              <Row k="Database" v={health.database === "postgres" ? "Postgres" : "SQLite"} />
              <Row k="Slack approvals" v={health.slack_enabled ? "On" : "Off"} />
              <Row k="Limit" v={`${health.rate_limit_per_hour} runs / hour`} />
            </dl>
          )}
        </div>
      </aside>

      <main className="min-w-0 px-5 pb-16 pt-8 sm:px-8 lg:px-12 lg:pt-10">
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
        <div className="mx-auto max-w-[1180px]">
          {route.name === "intakes" && <Intakes stats={stats} />}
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
      <dd className="truncate text-right font-medium text-ink">{v}</dd>
    </div>
  );
}
