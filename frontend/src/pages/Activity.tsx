// frontend/src/pages/Activity.tsx
import { useEffect, useState } from "react";
import { api, type ActivityEvent } from "../api";
import { stamp } from "../format";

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

export default function Activity() {
  const [rows, setRows] = useState<ActivityEvent[] | null>(null);

  useEffect(() => {
    const load = () => api.activity().then(setRows).catch(() => {});
    load();
    const t = setInterval(load, 8000);
    return () => clearInterval(t);
  }, []);

  return (
    <>
      <h1 className="display display-lg">Activity</h1>
      <p className="mt-2 max-w-[60ch] text-graphite">
        Every run, Slack message, approval and blocked request, newest first.
      </p>

      {rows && rows.length === 0 && <p className="mt-8 text-graphite">Nothing has happened yet. Run an intake to see events here.</p>}

      <ol className="relative mt-8 ml-1 border-l border-rule-strong">
        {(rows ?? []).map((e) => {
          const k = KIND[e.kind] ?? { label: e.kind, dot: "bg-graphite" };
          const cost = typeof e.meta?.cost_usd === "number" ? ` ($${(e.meta.cost_usd as number).toFixed(4)})` : "";
          return (
            <li key={e.id} className="relative pb-6 pl-6">
              <span aria-hidden className={`absolute -left-[5px] top-1.5 h-[9px] w-[9px] ${k.dot}`} />
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="font-semibold">{k.label}</span>
                <time className="text-sm text-graphite" dateTime={e.created_at}>{stamp(e.created_at)}</time>
              </div>
              <p className="mt-0.5 text-sm">
                {e.message}{cost}
                {e.actor !== "system" && <span className="text-graphite">, by {e.actor}</span>}
              </p>
              {e.intake_id && <a className="link text-sm" href={`#/intakes/${e.intake_id}`}>Open intake</a>}
            </li>
          );
        })}
      </ol>
    </>
  );
}
