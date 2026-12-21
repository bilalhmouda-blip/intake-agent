# backend/app/config.py
from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=None, extra="ignore")

    # LLM
    openrouter_api_key: str = ""
    llm_model: str = "anthropic/claude-haiku-5.5"
    llm_timeout_s: float = 120.0

    # Storage
    database_url: str = "sqlite:////opt/intake-agent/data/intake.db"

    # Guardrails
    daily_spend_cap_usd: float = 1.00
    rate_limit_per_hour: int = 10
    max_transcript_chars: int = 20000

    # Slack (optional)
    slack_bot_token: str = ""
    slack_signing_secret: str = ""
    slack_channel_id: str = ""

    # n8n (optional): notified on every approve / reject decision
    n8n_decision_webhook_url: str = ""
    n8n_webhook_token: str = ""

    # Web
    cors_origins: str = "*"
    public_dashboard_url: str = ""

    @property
    def slack_enabled(self) -> bool:
        return bool(self.slack_bot_token and self.slack_channel_id)

    @property
    def cors_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
