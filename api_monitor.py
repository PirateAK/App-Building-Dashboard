"""API usage connectors for the App Building Dashboard.

Secrets are encrypted on the server with a local key file (or DASHBOARD_SECRET_KEY).
The browser only ever receives the display data returned by fetch_usage().
"""

from __future__ import annotations

import math
import os
import re
import sys
from datetime import datetime, timedelta, timezone
from typing import Any
from urllib.parse import quote, urlparse

import httpx
from cryptography.fernet import Fernet, InvalidToken


class ProviderError(Exception):
    """A safe, user-facing error from a provider check."""


# --- Provider metadata (also sent to the browser for the add/edit form) -----

PROVIDERS: dict[str, dict[str, Any]] = {
    "openai": {
        "name": "OpenAI",
        "short": "OpenAI",
        "secret_label": "Organization Admin key",
        "secret_required": True,
        "secret_hint": "Starts with sk-admin-. A normal project key will not work.",
        "help": (
            "Shows token use, requests, and spend for the last 30 days. "
            "Add a project ID or API key ID to show one app. Leave both blank "
            "to show the whole organization."
        ),
        "docs_url": "https://developers.openai.com/docs/api-reference/usage",
        "fields": [
            {
                "key": "project_id",
                "label": "OpenAI project ID",
                "type": "text",
                "required": False,
                "placeholder": "proj_...",
            },
            {
                "key": "api_key_id",
                "label": "OpenAI API key ID",
                "type": "text",
                "required": False,
                "placeholder": "key_...",
            },
        ],
    },
    "xai": {
        "name": "Grok (xAI)",
        "short": "Grok",
        "secret_label": "Management key",
        "secret_required": True,
        "secret_hint": (
            "This is not the normal Grok API key. Create it in Grok Console "
            "under Settings > Management Keys."
        ),
        "help": (
            "Shows team-wide tokens, requests, and spend for the last 30 days. "
            "The Management API needs a team ID."
        ),
        "docs_url": "https://docs.x.ai/developers/management-api-guide",
        "fields": [
            {
                "key": "team_id",
                "label": "xAI team ID",
                "type": "text",
                "required": True,
                "placeholder": "team-...",
            },
        ],
    },
    "resend": {
        "name": "Resend",
        "short": "Resend",
        "secret_label": "Full-access API key",
        "secret_required": True,
        "secret_hint": "Sending-only keys will not work.",
        "help": "Shows account-wide email quota and limits.",
        "docs_url": "https://resend.com/docs/api-reference/usage/retrieve-usage",
        "fields": [],
    },
    "tripo": {
        "name": "Tripo",
        "short": "Tripo",
        "secret_label": "Tripo API key",
        "secret_required": True,
        "secret_hint": "Create it in the Tripo Console under API Keys.",
        "help": "Shows balance and successful task usage for the last 30 days.",
        "docs_url": "https://developers.tripo3d.ai/en/docs/account",
        "fields": [],
    },
    "supabase": {
        "name": "Supabase",
        "short": "Supabase",
        "secret_label": "Account access token",
        "secret_required": True,
        "secret_hint": (
            "Create a scoped Supabase personal access token with usage read "
            "access. A project API key will not work."
        ),
        "help": (
            "Shows project REST, auth, storage, and realtime request counts."
        ),
        "docs_url": (
            "https://supabase.com/docs/reference/api/"
            "v1-get-project-usage-api-count"
        ),
        "fields": [
            {
                "key": "project_ref",
                "label": "Supabase project ref",
                "type": "text",
                "required": True,
                "placeholder": "abcdefghijklmnopqrst",
            },
        ],
    },
    "neon": {
        "name": "Neon",
        "short": "Neon",
        "secret_label": "Neon API key",
        "secret_required": True,
        "secret_hint": "Create it in the Neon Console under Account settings.",
        "help": (
            "Shows compute, transfer, and function usage for the project. "
            "Detailed daily history needs a paid Neon plan."
        ),
        "docs_url": "https://neon.com/docs/guides/consumption-metrics",
        "fields": [
            {
                "key": "project_id",
                "label": "Neon project ID",
                "type": "text",
                "required": True,
                "placeholder": "aged-wildflower-123456",
            },
            {
                "key": "org_id",
                "label": "Neon organization ID (optional)",
                "type": "text",
                "required": False,
                "placeholder": "org-...",
                "hint": (
                    "Add this for daily history on paid plans. Leave blank for "
                    "current billing period totals."
                ),
            },
        ],
    },
    "exa": {
        "name": "Exa",
        "short": "Exa",
        "secret_label": "Team Management service key",
        "secret_required": True,
        "secret_hint": (
            "Exa must enable Team Management for your team. Your normal "
            "search key will not work."
        ),
        "help": (
            "Shows remaining credits and, when you add a key ID, that key's "
            "spend for the last 30 days."
        ),
        "docs_url": "https://exa.ai/docs/reference/team-management/get-team-credits",
        "fields": [
            {
                "key": "api_key_id",
                "label": "Exa API key public ID (optional)",
                "type": "text",
                "required": False,
                "placeholder": "key_...",
                "hint": "Use the key's public ID, not the secret value.",
            },
        ],
    },
    "manual": {
        "name": "Manual entry",
        "short": "Manual",
        "secret_label": "",
        "secret_required": False,
        "secret_hint": "",
        "help": (
            "Use this for Gemini keys, Stripe, or any API without a usage "
            "endpoint. Add a link to the page where you update the numbers. "
            "Edit the connection to update the values."
        ),
        "docs_url": "",
        "fields": [
            {
                "key": "unit",
                "label": "Unit",
                "type": "text",
                "required": True,
                "placeholder": "requests, tokens, credits...",
                "default": "requests",
            },
            {
                "key": "used",
                "label": "Used",
                "type": "number",
                "required": True,
                "placeholder": "0",
            },
            {
                "key": "limit",
                "label": "Limit (optional)",
                "type": "number",
                "required": False,
                "placeholder": "e.g. 1000",
            },
            {
                "key": "cost_usd",
                "label": "Cost in USD (optional)",
                "type": "number",
                "required": False,
                "placeholder": "e.g. 12.50",
            },
            {
                "key": "source_url",
                "label": "Info link (optional)",
                "type": "url",
                "required": False,
                "placeholder": "https://dashboard.stripe.com/payments",
                "hint": "Opens the page where you get these numbers.",
                "wide": True,
            },
            {
                "key": "note",
                "label": "Note (optional)",
                "type": "text",
                "required": False,
                "placeholder": "e.g. Gemini API key",
                "wide": True,
            },
        ],
    },
}


def provider_info(provider: str) -> dict[str, Any]:
    info = PROVIDERS.get(provider)
    if not info:
        return {
            "id": provider,
            "name": provider,
            "short": provider,
            "secret_label": "",
            "secret_required": False,
            "secret_hint": "",
            "help": "",
            "docs_url": "",
            "fields": [],
        }
    out = {"id": provider}
    out.update(info)
    return out


def provider_metadata() -> list[dict[str, Any]]:
    return [provider_info(key) for key in PROVIDERS]


def validate_connection(
    provider: str,
    config: dict[str, Any],
    secret: str | None,
    existing_secret_ok: bool = False,
) -> tuple[dict[str, Any], str]:
    """Clean the config and secret before saving."""
    info = PROVIDERS.get(provider)
    if not info:
        raise ValueError("Choose a supported API provider.")
    if not isinstance(config, dict):
        config = {}

    clean: dict[str, Any] = {}
    for field in info.get("fields", []):
        key = field["key"]
        label = field.get("label") or key
        raw = config.get(key, "")
        if field.get("type") == "number":
            if raw is None or str(raw).strip() == "":
                if field.get("required"):
                    raise ValueError(f"{label} is required.")
                continue
            try:
                value = float(raw)
            except (TypeError, ValueError):
                raise ValueError(f"{label} must be a number.")
            if not math.isfinite(value) or value < 0:
                raise ValueError(f"{label} must be zero or more.")
            clean[key] = value
        elif field.get("type") == "url":
            value = "" if raw is None else str(raw).strip()
            if field.get("required") and not value:
                raise ValueError(f"{label} is required.")
            if value:
                if len(value) > 500:
                    raise ValueError(f"{label} is too long.")
                if re.match(r"^[a-z][a-z0-9+.-]*:", value, re.I) and not re.match(
                    r"^https?://", value, re.I
                ):
                    raise ValueError(
                        f"{label} must start with http:// or https://."
                    )
                if not re.match(r"^https?://", value, re.I):
                    value = "https://" + value
                parsed = urlparse(value)
                if (
                    not parsed.netloc
                    or any(ch.isspace() for ch in value)
                    or "." not in (parsed.hostname or "")
                ):
                    raise ValueError(f"{label} must be a valid web address.")
            clean[key] = value
        else:
            value = "" if raw is None else str(raw).strip()
            if field.get("required") and not value:
                raise ValueError(f"{label} is required.")
            if len(value) > 500:
                raise ValueError(f"{label} is too long.")
            clean[key] = value

    raw_secret = (secret or "").strip() if isinstance(secret, str) else ""
    if info.get("secret_required"):
        if not raw_secret and not existing_secret_ok:
            raise ValueError(
                f"{info.get('secret_label') or 'API key'} is required."
            )
    else:
        raw_secret = ""
    return clean, raw_secret


# --- Secret encryption ------------------------------------------------------

def _key_path() -> str:
    if getattr(sys, "frozen", False):
        base = os.path.dirname(sys.executable)
    else:
        base = os.path.dirname(os.path.abspath(__file__))
    return os.path.join(base, ".dashboard-key")


def _load_key() -> bytes:
    env_key = (os.environ.get("DASHBOARD_SECRET_KEY") or "").strip()
    if env_key:
        return env_key.encode("utf-8")
    path = _key_path()
    try:
        if os.path.isfile(path):
            with open(path, "rb") as handle:
                key = handle.read().strip()
            if key:
                return key
    except OSError as exc:
        raise RuntimeError(f"Could not read the dashboard key file: {exc}")
    key = Fernet.generate_key()
    try:
        with open(path, "wb") as handle:
            handle.write(key)
        try:
            os.chmod(path, 0o600)
        except OSError:
            pass
    except OSError as exc:
        raise RuntimeError(f"Could not create the dashboard key file: {exc}")
    return key


def encrypt_secret(secret: str) -> str:
    if not secret:
        return ""
    return Fernet(_load_key()).encrypt(secret.encode("utf-8")).decode("ascii")


def decrypt_secret(token: str) -> str:
    if not token:
        return ""
    try:
        return Fernet(_load_key()).decrypt(token.encode("ascii")).decode("utf-8")
    except (InvalidToken, ValueError):
        raise ProviderError(
            "The saved API key could not be read. Edit this connection and "
            "enter the key again."
        )


# --- HTTP and formatting helpers -------------------------------------------

def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.astimezone(timezone.utc).strftime("%Y-%m-%dT%H:%M:%SZ")


def _friendly_time(value: Any) -> str:
    if not value:
        return ""
    try:
        text = str(value).replace("Z", "+00:00")
        dt = datetime.fromisoformat(text)
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc).strftime("%b %d, %Y %H:%M UTC")
    except Exception:
        return ""


def _date_label(date_text: str) -> str:
    try:
        return datetime.strptime(date_text, "%Y-%m-%d").strftime("%b %d")
    except ValueError:
        return date_text


def _series(daily: dict[str, dict[str, float]]) -> list[dict[str, Any]]:
    points: list[dict[str, Any]] = []
    for date_text in sorted(key for key in daily if key):
        values = {}
        for key, value in daily[date_text].items():
            try:
                values[key] = round(float(value), 6)
            except (TypeError, ValueError):
                continue
        points.append(
            {
                "date": date_text,
                "label": _date_label(date_text),
                "values": values,
            }
        )
    return points


def _error_detail(resp: httpx.Response, secret: str) -> str:
    detail = ""
    try:
        body = resp.json()
        if isinstance(body, dict):
            err = body.get("error")
            if isinstance(err, dict):
                detail = str(err.get("message") or err.get("error") or "")
            elif isinstance(err, str):
                detail = err
            if not detail:
                for key in ("detail", "message", "error_description"):
                    value = body.get(key)
                    if isinstance(value, str) and value.strip():
                        detail = value
                        break
    except Exception:
        detail = (resp.text or "").strip()[:200]
    detail = " ".join(detail.split())[:300]
    if secret:
        detail = detail.replace(secret, "***")
    return detail


def _request_json(
    method: str,
    url: str,
    provider_name: str,
    secret: str = "",
    **kwargs: Any,
) -> Any:
    try:
        resp = httpx.request(
            method,
            url,
            timeout=20.0,
            follow_redirects=True,
            **kwargs,
        )
    except httpx.TimeoutException:
        raise ProviderError(f"{provider_name} took too long to answer.")
    except httpx.HTTPError:
        raise ProviderError(f"Could not reach {provider_name}.")
    if resp.status_code in (401, 403):
        detail = _error_detail(resp, secret)
        suffix = f" ({detail})" if detail else ""
        raise ProviderError(
            f"{provider_name} rejected the key or permissions{suffix}."
        )
    if resp.status_code == 429:
        raise ProviderError(
            f"{provider_name} rate limit reached. Try again later."
        )
    if resp.status_code >= 400:
        detail = _error_detail(resp, secret)
        raise ProviderError(
            f"{provider_name} returned HTTP {resp.status_code}"
            + (f": {detail}" if detail else ".")
        )
    try:
        return resp.json()
    except ValueError:
        raise ProviderError(f"{provider_name} returned an unexpected response.")


def _date_from_epoch(value: Any) -> str:
    try:
        return datetime.fromtimestamp(int(value), tz=timezone.utc).strftime(
            "%Y-%m-%d"
        )
    except (TypeError, ValueError, OSError):
        return ""


# --- Provider connectors ---------------------------------------------------

def _fetch_openai(config: dict[str, Any], secret: str) -> dict[str, Any]:
    now = _now()
    start = now - timedelta(days=30)
    headers = {"Authorization": f"Bearer {secret}"}
    base = "https://api.openai.com/v1"
    filters: list[tuple[str, str]] = []
    if config.get("project_id"):
        filters.append(("project_ids", str(config["project_id"])))
    if config.get("api_key_id"):
        filters.append(("api_key_ids", str(config["api_key_id"])))

    usage_params: list[tuple[str, Any]] = [
        ("start_time", int(start.timestamp())),
        ("end_time", int(now.timestamp())),
        ("bucket_width", "1d"),
        ("limit", 31),
    ] + filters
    usage = _request_json(
        "GET",
        f"{base}/organization/usage/completions",
        "OpenAI",
        secret,
        headers=headers,
        params=usage_params,
    )
    daily: dict[str, dict[str, float]] = {}
    for bucket in usage.get("data") or []:
        date_text = _date_from_epoch(bucket.get("start_time"))
        if not date_text:
            continue
        row = daily.setdefault(
            date_text, {"tokens": 0.0, "requests": 0.0, "cost": 0.0}
        )
        for result in bucket.get("results") or []:
            row["tokens"] += float(result.get("input_tokens") or 0) + float(
                result.get("output_tokens") or 0
            )
            row["requests"] += float(result.get("num_model_requests") or 0)

    cost_params: list[tuple[str, Any]] = [
        ("start_time", int(start.timestamp())),
        ("end_time", int(now.timestamp())),
        ("bucket_width", "1d"),
        ("limit", 31),
    ] + filters
    costs = _request_json(
        "GET",
        f"{base}/organization/costs",
        "OpenAI",
        secret,
        headers=headers,
        params=cost_params,
    )
    for bucket in costs.get("data") or []:
        date_text = _date_from_epoch(bucket.get("start_time"))
        if not date_text:
            continue
        row = daily.setdefault(
            date_text, {"tokens": 0.0, "requests": 0.0, "cost": 0.0}
        )
        for result in bucket.get("results") or []:
            amount = result.get("amount") or {}
            row["cost"] += float(amount.get("value") or 0)

    total_cost = sum(row["cost"] for row in daily.values())
    total_tokens = sum(row["tokens"] for row in daily.values())
    total_requests = sum(row["requests"] for row in daily.values())
    scoped = bool(config.get("project_id") or config.get("api_key_id"))
    metrics = [
        {
            "key": "cost",
            "label": "Spend (30d)",
            "used": round(total_cost, 4),
            "limit": None,
            "unit": "USD",
        },
        {
            "key": "tokens",
            "label": "Tokens (30d)",
            "used": round(total_tokens, 2),
            "limit": None,
            "unit": "tokens",
        },
        {
            "key": "requests",
            "label": "Requests (30d)",
            "used": round(total_requests),
            "limit": None,
            "unit": "requests",
        },
    ]
    notes = ["Shows the last 30 days."]
    if scoped:
        bits = []
        if config.get("project_id"):
            bits.append(f"project {config['project_id']}")
        if config.get("api_key_id"):
            bits.append(f"API key {config['api_key_id']}")
        notes.append("Filtered to " + " and ".join(bits) + ".")
    else:
        notes.append(
            "This is the whole OpenAI organization. Add a project ID or API "
            "key ID to show one app."
        )
    return {
        "primary": "cost",
        "metrics": metrics,
        "notes": notes,
        "series": _series(daily),
        "scope": "app" if scoped else "account",
    }


def _fetch_xai(config: dict[str, Any], secret: str) -> dict[str, Any]:
    now = _now()
    start = now - timedelta(days=30)
    fmt = "%Y-%m-%d %H:%M:%S"
    team_id = quote(str(config["team_id"]), safe="")
    body = {
        "analyticsRequest": {
            "timeRange": {
                "startTime": start.strftime(fmt),
                "endTime": now.strftime(fmt),
                "timezone": "Etc/GMT",
            },
            "timeUnit": "TIME_UNIT_DAY",
            "values": [
                {"name": "units", "aggregation": "AGGREGATION_SUM"},
                {"name": "usd", "aggregation": "AGGREGATION_SUM"},
                {"name": "transactions", "aggregation": "AGGREGATION_SUM"},
            ],
            "groupBy": [],
            "filters": [],
        }
    }
    data = _request_json(
        "POST",
        f"https://management-api.x.ai/v1/billing/teams/{team_id}/usage",
        "xAI",
        secret,
        headers={
            "Authorization": f"Bearer {secret}",
            "Content-Type": "application/json",
        },
        json=body,
    )
    daily: dict[str, dict[str, float]] = {}
    for series in data.get("timeSeries") or []:
        for point in series.get("dataPoints") or []:
            date_text = str(point.get("timestamp") or "")[:10]
            if len(date_text) != 10:
                continue
            values = point.get("values") or []
            row = daily.setdefault(
                date_text,
                {"units": 0.0, "cost": 0.0, "requests": 0.0},
            )
            if len(values) > 0:
                row["units"] += float(values[0] or 0)
            if len(values) > 1:
                row["cost"] += float(values[1] or 0)
            if len(values) > 2:
                row["requests"] += float(values[2] or 0)

    total_cost = sum(row["cost"] for row in daily.values())
    total_units = sum(row["units"] for row in daily.values())
    total_requests = sum(row["requests"] for row in daily.values())
    metrics = [
        {
            "key": "cost",
            "label": "Spend (30d)",
            "used": round(total_cost, 4),
            "limit": None,
            "unit": "USD",
        },
        {
            "key": "units",
            "label": "Usage units (30d)",
            "used": round(total_units, 2),
            "limit": None,
            "unit": "units",
            "detail": "Tokens, images, or other billable units.",
        },
        {
            "key": "requests",
            "label": "Requests (30d)",
            "used": round(total_requests),
            "limit": None,
            "unit": "requests",
        },
    ]
    return {
        "primary": "cost",
        "metrics": metrics,
        "notes": [
            f"Team-wide usage for team {config['team_id']}.",
            "Shows the last 30 days.",
        ],
        "series": _series(daily),
        "scope": "account",
    }


def _fetch_resend(config: dict[str, Any], secret: str) -> dict[str, Any]:
    data = _request_json(
        "GET",
        "https://api.resend.com/usage",
        "Resend",
        secret,
        headers={"Authorization": f"Bearer {secret}"},
    )
    metrics: list[dict[str, Any]] = []

    def add_quota(
        key: str,
        label: str,
        obj: Any,
        unit: str = "emails",
        detail: str = "",
    ) -> None:
        if not isinstance(obj, dict) or "used" not in obj:
            return
        limit = obj.get("limit")
        metrics.append(
            {
                "key": key,
                "label": label,
                "used": float(obj.get("used") or 0),
                "limit": float(limit) if limit is not None else None,
                "unit": unit,
                "detail": detail,
            }
        )

    emails = data.get("emails") or {}
    daily = emails.get("daily") or {}
    monthly = emails.get("monthly") or {}
    reset_daily = _friendly_time(daily.get("resets_at"))
    reset_monthly = _friendly_time(monthly.get("resets_at"))
    add_quota(
        "emails_today",
        "Emails today",
        daily,
        detail=f"Resets {reset_daily}" if reset_daily else "",
    )
    add_quota(
        "emails_month",
        "Emails this month",
        monthly,
        detail=f"Resets {reset_monthly}" if reset_monthly else "",
    )
    add_quota("contacts", "Contacts", data.get("contacts"), unit="contacts")
    add_quota("domains", "Domains", data.get("domains"), unit="domains")

    primary = (
        "emails_today"
        if (daily.get("limit") if isinstance(daily, dict) else None) is not None
        else "emails_month"
    )
    return {
        "primary": primary,
        "metrics": metrics,
        "notes": ["Account-wide Resend quota and limits."],
        "series": [],
        "scope": "account",
    }


def _fetch_tripo(config: dict[str, Any], secret: str) -> dict[str, Any]:
    base = "https://openapi.tripo3d.ai/v3"
    headers = {"Authorization": f"Bearer {secret}"}
    balance_data = _request_json(
        "GET",
        f"{base}/account/balance",
        "Tripo",
        secret,
        headers=headers,
    )
    bdata = balance_data.get("data") or {}
    balance = float(bdata.get("balance") or 0)
    frozen = float(bdata.get("frozen") or 0)
    currency = str(bdata.get("currency") or "USD")
    balance_amount = bdata.get("balance_amount")
    detail = f"Frozen: {frozen:g} credits"
    if balance_amount is not None:
        detail = f"{currency} {balance_amount} · " + detail

    total_credits = 0.0
    total_cost = 0.0
    notes = ["Shows successful Tripo tasks only.", "Shows the last 30 days."]
    now = _now()
    start = now - timedelta(days=30)
    cursor: str | None = None
    pages = 0
    history_ok = True
    while pages < 3:
        params: dict[str, Any] = {
            "start_time": _iso(start),
            "end_time": _iso(now),
            "page_size": 100,
        }
        if cursor:
            params["cursor"] = cursor
        try:
            page = _request_json(
                "GET",
                f"{base}/account/usage/history",
                "Tripo",
                secret,
                headers=headers,
                params=params,
            )
        except ProviderError as exc:
            history_ok = False
            notes.append(f"Usage history could not be read: {exc}")
            break
        payload = page.get("data") or {}
        items = payload.get("items") or []
        for item in items:
            total_credits += float(item.get("credits_consumed") or 0)
            total_cost += float(item.get("cost_amount") or 0)
        cursor = payload.get("next_cursor")
        if not payload.get("has_more") or not cursor:
            break
        pages += 1

    metrics = [
        {
            "key": "balance",
            "label": "Balance",
            "used": round(balance, 2),
            "limit": None,
            "unit": "credits",
            "detail": detail,
        },
    ]
    if history_ok:
        metrics += [
            {
                "key": "credits_used",
                "label": "Credits used (30d)",
                "used": round(total_credits, 2),
                "limit": None,
                "unit": "credits",
            },
            {
                "key": "cost",
                "label": "Spend (30d)",
                "used": round(total_cost, 4),
                "limit": None,
                "unit": "USD",
            },
        ]
    return {
        "primary": "balance",
        "metrics": metrics,
        "notes": notes,
        "series": [],
        "scope": "app",
    }


def _fetch_supabase(config: dict[str, Any], secret: str) -> dict[str, Any]:
    ref = quote(str(config["project_ref"]), safe="")
    url = (
        f"https://api.supabase.com/v1/projects/{ref}/analytics/endpoints/"
        "usage.api-counts"
    )
    data = _request_json(
        "GET",
        url,
        "Supabase",
        secret,
        headers={"Authorization": f"Bearer {secret}"},
    )
    rows = data.get("result") or []
    if data.get("error") and not rows:
        raise ProviderError(f"Supabase returned an error: {data['error']}")
    fields = {
        "rest": "total_rest_requests",
        "auth": "total_auth_requests",
        "storage": "total_storage_requests",
        "realtime": "total_realtime_requests",
    }
    totals = {key: 0.0 for key in fields}
    daily: dict[str, dict[str, float]] = {}
    for row in rows:
        date_text = str(row.get("timestamp") or "")[:10]
        if len(date_text) != 10:
            continue
        day = daily.setdefault(
            date_text,
            {
                "requests": 0.0,
                "rest": 0.0,
                "auth": 0.0,
                "storage": 0.0,
                "realtime": 0.0,
            },
        )
        day_total = 0.0
        for key, field in fields.items():
            value = float(row.get(field) or 0)
            totals[key] += value
            day[key] += value
            day_total += value
        day["requests"] += day_total
    total_requests = sum(totals.values())
    metrics = [
        {
            "key": "requests",
            "label": "API requests",
            "used": round(total_requests),
            "limit": None,
            "unit": "requests",
            "detail": "Sum of REST, auth, storage, and realtime requests.",
        },
        {
            "key": "rest",
            "label": "REST requests",
            "used": round(totals["rest"]),
            "limit": None,
            "unit": "requests",
        },
        {
            "key": "auth",
            "label": "Auth requests",
            "used": round(totals["auth"]),
            "limit": None,
            "unit": "requests",
        },
        {
            "key": "storage",
            "label": "Storage requests",
            "used": round(totals["storage"]),
            "limit": None,
            "unit": "requests",
        },
        {
            "key": "realtime",
            "label": "Realtime requests",
            "used": round(totals["realtime"]),
            "limit": None,
            "unit": "requests",
        },
    ]
    return {
        "primary": "requests",
        "metrics": metrics,
        "notes": [
            f"Project-wide request counts for {config['project_ref']}.",
            "Totals come from the rows returned by the Supabase usage API.",
        ],
        "series": _series(daily),
        "scope": "app",
    }


def _fetch_neon(config: dict[str, Any], secret: str) -> dict[str, Any]:
    headers = {
        "Authorization": f"Bearer {secret}",
        "Accept": "application/json",
    }
    base = "https://console.neon.tech/api/v2"
    project_id = str(config["project_id"])
    org_id = str(config.get("org_id") or "").strip()
    notes: list[str] = []

    if org_id:
        now = _now()
        start = now - timedelta(days=30)
        params: list[tuple[str, str]] = [
            ("from", _iso(start)),
            ("to", _iso(now)),
            ("granularity", "daily"),
            ("org_id", org_id),
            ("project_ids", project_id),
            (
                "metrics",
                "compute_unit_seconds,public_network_transfer_bytes,"
                "functions_invocations,ai_gateway_total_tokens",
            ),
            ("limit", "100"),
        ]
        try:
            data = _request_json(
                "GET",
                f"{base}/consumption_history/v2/projects",
                "Neon",
                secret,
                headers=headers,
                params=params,
            )
            raw_daily: dict[str, dict[str, float]] = {}
            for project in data.get("projects") or []:
                for period in project.get("periods") or []:
                    for consumption in period.get("consumption") or []:
                        date_text = str(
                            consumption.get("timeframe_start") or ""
                        )[:10]
                        if len(date_text) != 10:
                            continue
                        row = raw_daily.setdefault(
                            date_text,
                            {
                                "compute": 0.0,
                                "transfer": 0.0,
                                "functions": 0.0,
                                "ai_tokens": 0.0,
                            },
                        )
                        for metric in consumption.get("metrics") or []:
                            name = metric.get("metric_name")
                            value = float(metric.get("value") or 0)
                            if name == "compute_unit_seconds":
                                row["compute"] += value
                            elif name == "public_network_transfer_bytes":
                                row["transfer"] += value
                            elif name == "functions_invocations":
                                row["functions"] += value
                            elif name == "ai_gateway_total_tokens":
                                row["ai_tokens"] += value
            if raw_daily:
                daily: dict[str, dict[str, float]] = {}
                for date_text, values in raw_daily.items():
                    daily[date_text] = {
                        "compute": values["compute"] / 3600.0,
                        "transfer": values["transfer"] / 1_000_000_000.0,
                        "functions": values["functions"],
                        "ai_tokens": values["ai_tokens"],
                    }
                compute = sum(v["compute"] for v in daily.values())
                transfer = sum(v["transfer"] for v in daily.values())
                functions = sum(v["functions"] for v in daily.values())
                ai_tokens = sum(v["ai_tokens"] for v in daily.values())
                metrics = [
                    {
                        "key": "compute",
                        "label": "Compute (30d)",
                        "used": round(compute, 3),
                        "limit": None,
                        "unit": "CU-hours",
                    },
                    {
                        "key": "transfer",
                        "label": "Data transfer (30d)",
                        "used": round(transfer, 4),
                        "limit": None,
                        "unit": "GB",
                    },
                ]
                if functions > 0:
                    metrics.append(
                        {
                            "key": "functions",
                            "label": "Function calls (30d)",
                            "used": round(functions),
                            "limit": None,
                            "unit": "requests",
                        }
                    )
                if ai_tokens > 0:
                    metrics.append(
                        {
                            "key": "ai_tokens",
                            "label": "AI Gateway tokens (30d)",
                            "used": round(ai_tokens),
                            "limit": None,
                            "unit": "tokens",
                        }
                    )
                notes.append("Paid-plan consumption data can lag about 15 minutes.")
                notes.append("Shows the last 30 days.")
                return {
                    "primary": "compute",
                    "metrics": metrics,
                    "notes": notes,
                    "series": _series(daily),
                    "scope": "app",
                }
        except ProviderError:
            # Free plans return 403 from the consumption API. Fall through to
            # the project-detail snapshot, which works on every plan.
            pass

    data = _request_json(
        "GET",
        f"{base}/projects/{quote(project_id, safe='')}",
        "Neon",
        secret,
        headers=headers,
    )
    project = data.get("project") or {}
    compute_hours = float(project.get("compute_time_seconds") or 0) / 3600.0
    transfer_gb = float(project.get("data_transfer_bytes") or 0) / 1e9
    storage_gb_hours = float(project.get("data_storage_bytes_hour") or 0) / 1e9
    period_start = _friendly_time(project.get("consumption_period_start"))
    detail = f"Since {period_start}" if period_start else ""
    metrics = [
        {
            "key": "compute",
            "label": "Compute (billing period)",
            "used": round(compute_hours, 3),
            "limit": None,
            "unit": "CU-hours",
            "detail": detail,
        },
        {
            "key": "transfer",
            "label": "Data transfer",
            "used": round(transfer_gb, 4),
            "limit": None,
            "unit": "GB",
        },
        {
            "key": "storage",
            "label": "Storage",
            "used": round(storage_gb_hours, 2),
            "limit": None,
            "unit": "GB-hours",
        },
    ]
    if org_id:
        notes.append(
            "Detailed history was not available. Showing current billing "
            "period totals."
        )
    else:
        notes.append(
            "Showing current billing period totals. Add an organization ID "
            "for daily history on paid plans."
        )
    return {
        "primary": "compute",
        "metrics": metrics,
        "notes": notes,
        "series": [],
        "scope": "app",
    }


def _fetch_exa(config: dict[str, Any], secret: str) -> dict[str, Any]:
    headers = {"x-api-key": secret}
    base = "https://admin-api.exa.ai/team-management"
    credits = _request_json(
        "GET",
        f"{base}/credits",
        "Exa",
        secret,
        headers=headers,
    )
    remaining = float(credits.get("credits_usd") or 0)
    metrics = [
        {
            "key": "credits",
            "label": "Remaining credits",
            "used": round(remaining, 2),
            "limit": None,
            "unit": "USD",
        }
    ]
    notes = ["Team credit balance can lag by up to 5 minutes."]
    api_key_id = str(config.get("api_key_id") or "").strip()
    primary = "credits"
    if api_key_id:
        now = _now()
        start = now - timedelta(days=30)
        try:
            usage = _request_json(
                "GET",
                f"{base}/api-keys/{quote(api_key_id, safe='')}/usage",
                "Exa",
                secret,
                headers=headers,
                params={
                    "start_date": _iso(start),
                    "end_date": _iso(now),
                },
            )
            spend = float(usage.get("total_cost_usd") or 0)
            metrics.insert(
                0,
                {
                    "key": "cost",
                    "label": "Spend (30d)",
                    "used": round(spend, 4),
                    "limit": None,
                    "unit": "USD",
                },
            )
            primary = "cost"
            key_name = usage.get("api_key_name") or api_key_id
            notes.append(f"Spend for key {key_name} over the last 30 days.")
        except ProviderError as exc:
            notes.append(f"Key spend could not be read: {exc}")
    else:
        notes.append(
            "Add an Exa API key public ID to show spend for one key."
        )
    return {
        "primary": primary,
        "metrics": metrics,
        "notes": notes,
        "series": [],
        "scope": "app" if api_key_id else "account",
    }


def _fetch_manual(config: dict[str, Any], secret: str) -> dict[str, Any]:
    unit = str(config.get("unit") or "requests").strip() or "requests"
    used = float(config.get("used") or 0)
    limit = config.get("limit")
    metrics = [
        {
            "key": "usage",
            "label": "Usage",
            "used": round(used, 4),
            "limit": float(limit) if limit is not None else None,
            "unit": unit,
        }
    ]
    cost = config.get("cost_usd")
    if cost is not None:
        metrics.append(
            {
                "key": "cost",
                "label": "Cost",
                "used": round(float(cost), 4),
                "limit": None,
                "unit": "USD",
            }
        )
    notes = []
    note = str(config.get("note") or "").strip()
    if note:
        notes.append(note)
    notes.append("Manual entry. Edit this connection to update the values.")
    return {
        "primary": "usage",
        "metrics": metrics,
        "notes": notes,
        "series": [],
        "scope": "app",
    }


_FETCHERS = {
    "openai": _fetch_openai,
    "xai": _fetch_xai,
    "resend": _fetch_resend,
    "tripo": _fetch_tripo,
    "supabase": _fetch_supabase,
    "neon": _fetch_neon,
    "exa": _fetch_exa,
    "manual": _fetch_manual,
}


def fetch_usage(
    provider: str,
    config: dict[str, Any],
    secret: str,
) -> dict[str, Any]:
    info = PROVIDERS.get(provider)
    if not info:
        raise ProviderError("Unknown API provider.")
    if info.get("secret_required") and not secret:
        raise ProviderError(
            f"{info.get('secret_label') or 'API key'} is missing. "
            "Edit this connection and add the key."
        )
    fetcher = _FETCHERS.get(provider)
    if not fetcher:
        raise ProviderError("This provider is not supported.")
    try:
        return fetcher(config or {}, secret or "")
    except ProviderError:
        raise
    except Exception as exc:
        raise ProviderError(
            f"Could not read usage from {info.get('name', provider)} "
            f"({type(exc).__name__})."
        ) from exc
