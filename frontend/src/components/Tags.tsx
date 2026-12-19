// frontend/src/components/Tags.tsx
import type { Feasibility, Priority, Severity, Status } from "../api";

const STATUS: Record<Status, { label: string; cls: string; dot: string }> = {
  pending: { label: "Awaiting approval", cls: "bg-amber-tint text-ink", dot: "bg-amber" },
  approved: { label: "Approved", cls: "bg-go-tint text-go", dot: "bg-go" },
  rejected: { label: "Rejected", cls: "bg-stop-tint text-stop", dot: "bg-stop" },
  failed: { label: "Failed", cls: "bg-paper text-graphite", dot: "bg-graphite" },
  processing: { label: "Processing", cls: "bg-blueprint-tint text-blueprint", dot: "bg-blueprint" },
};

export function StatusTag({ status }: { status: Status }) {
  const s = STATUS[status] ?? STATUS.failed;
  return (
    <span className={`inline-flex items-center gap-2 px-2 py-0.5 text-[13px] font-medium ${s.cls}`}>
      <span aria-hidden className={`h-2 w-2 ${s.dot}`} />
      {s.label}
    </span>
  );
}

const PRIORITY: Record<Priority, string> = {
  critical: "border-stop text-stop",
  high: "border-amber text-ink",
  normal: "border-rule-strong text-graphite",
};

export function PriorityTag({ p }: { p: Priority }) {
  return <span className={`inline-block border px-1.5 text-xs font-medium capitalize ${PRIORITY[p]}`}>{p}</span>;
}

const SEVERITY: Record<Severity, { bar: string; label: string }> = {
  high: { bar: "bg-stop", label: "High" },
  medium: { bar: "bg-amber", label: "Medium" },
  low: { bar: "bg-rule-strong", label: "Low" },
};

export function SeverityBar({ s }: { s: Severity }) {
  const v = SEVERITY[s];
  const n = s === "high" ? 3 : s === "medium" ? 2 : 1;
  return (
    <span className="inline-flex items-center gap-2 text-xs text-graphite" title={`${v.label} severity`}>
      <span aria-hidden className="flex gap-0.5">
        {[1, 2, 3].map((i) => <span key={i} className={`h-3 w-1.5 ${i <= n ? v.bar : "bg-rule"}`} />)}
      </span>
      {v.label}
    </span>
  );
}

const FEAS: Record<Feasibility, { label: string; cls: string }> = {
  native: { label: "Built in", cls: "text-go" },
  api: { label: "Via API", cls: "text-blueprint" },
  custom_build: { label: "Custom build", cls: "text-ink" },
  not_feasible: { label: "Not feasible", cls: "text-stop" },
};

export function FeasibilityTag({ f }: { f: Feasibility }) {
  const v = FEAS[f];
  return <span className={`text-sm font-semibold ${v.cls}`}>{v.label}</span>;
}
