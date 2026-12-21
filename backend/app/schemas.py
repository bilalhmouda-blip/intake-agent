# backend/app/schemas.py
"""Structured output contract for the intake agent.

Every field is required (nullable where information may be missing) and
extra keys are forbidden, so the JSON schema is valid for strict
structured-output mode.
"""
from __future__ import annotations

from datetime import datetime
from typing import Literal, Optional

from pydantic import BaseModel, ConfigDict, Field


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class ClientProfile(Strict):
    business_name: str
    trade: str = Field(description="e.g. Roofing, HVAC, Kitchen remodeling")
    location: str
    service_area: Optional[str]
    team_size: Optional[str]
    current_marketing: Optional[str] = Field(description="What they do today for leads")
    goals: list[str]
    monthly_ad_budget: Optional[str]
    timeline: Optional[str]
    decision_maker: Optional[str]


class FunnelStep(Strict):
    stage: str = Field(description="Short name, e.g. 'Meta Ads', 'Speed-to-lead SMS'")
    tool: str = Field(description="Platform used, e.g. Meta Ads, GoHighLevel, Twilio")
    description: str
    kpi: str = Field(description="Metric to track for this step")


class AccessItem(Strict):
    platform: str
    access_level: str = Field(description="e.g. Admin, Partner access, Editor")
    priority: Literal["critical", "high", "normal"]
    reason: str
    how_to_grant: list[str] = Field(description="Short numbered steps the client follows")


class Integration(Strict):
    name: str
    purpose: str
    feasibility: Literal["native", "api", "custom_build", "not_feasible"]
    notes: str


class Risk(Strict):
    title: str
    severity: Literal["low", "medium", "high"]
    detail: str
    mitigation: str


class IntakePlan(Strict):
    summary: str = Field(description="3-4 sentence executive summary")
    client: ClientProfile
    funnel: list[FunnelStep]
    access_checklist: list[AccessItem]
    integrations: list[Integration]
    risks: list[Risk]
    open_questions: list[str]
    estimated_setup_days: int


class IntakeCreate(BaseModel):
    transcript: str
    sample_id: Optional[str] = None
    channel: Optional[Literal["n8n"]] = None  # set when an automation submits the transcript


class Decision(BaseModel):
    decision: Literal["approved", "rejected"]
    note: Optional[str] = None


class IntakeSummary(BaseModel):
    id: str
    created_at: datetime
    status: str
    business_name: Optional[str]
    trade: Optional[str]
    location: Optional[str]
    model: Optional[str]
    cost_usd: float
    latency_ms: int
    source: str


class IntakeDetail(IntakeSummary):
    prompt_tokens: int
    completion_tokens: int
    decided_by: Optional[str]
    decided_at: Optional[datetime]
    slack_posted: bool
    error: Optional[str]
    plan: Optional[IntakePlan]
    transcript_chars: int
