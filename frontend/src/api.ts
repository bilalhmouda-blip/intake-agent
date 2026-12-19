// frontend/src/api.ts
const BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") ?? "";

export type Priority = "critical" | "high" | "normal";
export type Severity = "low" | "medium" | "high";
export type Feasibility = "native" | "api" | "custom_build" | "not_feasible";
export type Status = "pending" | "approved" | "rejected" | "failed" | "processing";

export interface Plan {
  summary: string;
  client: {
    business_name: string; trade: string; location: string; service_area: string | null;
    team_size: string | null; current_marketing: string | null; goals: string[];
    monthly_ad_budget: string | null; timeline: string | null; decision_maker: string | null;
  };
  funnel: { stage: string; tool: string; description: string; kpi: string }[];
  access_checklist: { platform: string; access_level: string; priority: Priority; reason: string; how_to_grant: string[] }[];
  integrations: { name: string; purpose: string; feasibility: Feasibility; notes: string }[];
  risks: { title: string; severity: Severity; detail: string; mitigation: string }[];
  open_questions: string[];
  estimated_setup_days: number;
}

export interface IntakeSummary {
  id: string; created_at: string; status: Status; business_name: string | null; trade: string | null;
  location: string | null; model: string | null; cost_usd: number; latency_ms: number; source: string;
}

export interface IntakeDetail extends IntakeSummary {
  prompt_tokens: number; completion_tokens: number; decided_by: string | null; decided_at: string | null;
  slack_posted: boolean; error: string | null; plan: Plan | null; transcript_chars: number;
}

export interface Stats {
  total: number; pending: number; approved: number; rejected: number; failed: number;
  avg_cost_usd: number; avg_latency_ms: number; spend_today_usd: number; spend_cap_usd: number;
  spend_total_usd: number; last_7_days: { date: string; count: number }[];
}

export interface Health {
  ok: boolean; model: string; llm_configured: boolean; slack_enabled: boolean; database: string;
  daily_spend_cap_usd: number; rate_limit_per_hour: number; max_transcript_chars: number;
}

export interface Sample { id: string; title: string; subtitle: string; transcript: string }

export interface ActivityEvent {
  id: number; created_at: string; kind: string; intake_id: string | null; actor: string; message: string;
  meta: Record<string, unknown> | null;
}

export interface QueueItem extends IntakeSummary {
  summary: string; critical_access: number; access_items: number; high_risks: number;
  setup_days: number | null; budget: string | null;
}

export interface Overview {
  queue: QueueItem[];
  days: { date: string; count: number; cost_usd: number }[];
  trades: { trade: string; count: number }[];
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); }
}

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let r: Response;
  try {
    r = await fetch(BASE + path, { ...init, headers: { "Content-Type": "application/json", ...(init?.headers ?? {}) } });
  } catch {
    throw new ApiError(0, "The server can't be reached. Check that the backend is running.");
  }
  if (!r.ok) {
    let msg = `Request failed (${r.status})`;
    try { const j = await r.json(); if (j?.detail) msg = typeof j.detail === "string" ? j.detail : msg; } catch { /* keep default */ }
    throw new ApiError(r.status, msg);
  }
  return r.json() as Promise<T>;
}

export const api = {
  health: () => req<Health>("/api/health"),
  samples: () => req<Sample[]>("/api/samples"),
  stats: () => req<Stats>("/api/stats"),
  intakes: () => req<IntakeSummary[]>("/api/intakes"),
  intake: (id: string) => req<IntakeDetail>(`/api/intakes/${id}`),
  activity: () => req<ActivityEvent[]>("/api/activity"),
  overview: () => req<Overview>("/api/overview"),
  create: (transcript: string, sample_id?: string) =>
    req<IntakeDetail>("/api/intakes", { method: "POST", body: JSON.stringify({ transcript, sample_id }) }),
  decide: (id: string, decision: "approved" | "rejected") =>
    req<IntakeDetail>(`/api/intakes/${id}/decision`, { method: "POST", body: JSON.stringify({ decision }) }),
  exportUrl: (id: string) => `${BASE}/api/intakes/${id}/export.md`,
};
