// frontend/src/components/SpendMeter.tsx
import { usd } from "../format";

export default function SpendMeter({ spent, cap, wide = false }: { spent: number; cap: number; wide?: boolean }) {
  const pct = cap > 0 ? Math.min(100, (spent / cap) * 100) : 0;
  const near = pct >= 80;
  return (
    <div>
      <div className="flex items-baseline justify-between gap-3 text-xs">
        <span className="text-graphite">API spend today</span>
        <span className="font-semibold">{usd(spent, wide ? 4 : 3)} <span className="font-normal text-graphite">of {usd(cap, 2)}</span></span>
      </div>
      <div className="relative mt-2 h-2 border border-rule-strong bg-sheet" role="meter" aria-valuemin={0}
           aria-valuemax={cap} aria-valuenow={spent} aria-label="API spend today">
        <div className={`h-full ${near ? "bg-stop" : "bg-amber"}`} style={{ width: spent > 0 ? `max(3px, ${pct}%)` : 0 }} />
        {[25, 50, 75].map((t) => (
          <span key={t} aria-hidden className="absolute top-0 h-full w-px bg-rule" style={{ left: `${t}%` }} />
        ))}
      </div>
    </div>
  );
}
