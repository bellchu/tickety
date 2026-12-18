from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime

import httpx
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from ..database import AtlassianSyncRun, ConfluenceSyncRun, JiraSyncRun

RunModel = type[ConfluenceSyncRun] | type[JiraSyncRun]


RUN_TIMEOUT = timedelta(hours=2)
INTERRUPTED = "Sync did not finish within two hours. Retry the sync."


class SyncConflict(Exception):
    pass


def _failure(exc: Exception, model: RunModel) -> tuple[str, datetime | None]:
    provider = "Jira" if model is JiraSyncRun else "Confluence"
    resource = "project" if model is JiraSyncRun else "space"
    if isinstance(exc, httpx.HTTPStatusError):
        code = exc.response.status_code
        if code == 429:
            retry = exc.response.headers.get("Retry-After", "")
            now = datetime.utcnow()
            try:
                delay = int(retry)
            except ValueError:
                try:
                    until = parsedate_to_datetime(retry).astimezone(timezone.utc).replace(tzinfo=None)
                    delay = int((until - now).total_seconds()) + 1
                except (TypeError, ValueError, OverflowError):
                    delay = 60
            return f"{provider} rate limit reached.", now + timedelta(seconds=max(1, min(delay, 86400)))
        if code in {401, 403}:
            return f"{provider} denied access (HTTP {code}). Check the account, token and {resource} permissions.", None
        if code == 404:
            return f"{provider} resource not found (HTTP 404). Check the site and {resource}.", None
        return f"{provider} returned HTTP {code}. Retry after checking service availability.", None
    if isinstance(exc, httpx.RequestError):
        return f"Could not reach {provider}. Check the connection and retry.", None
    if isinstance(exc, (ValueError, KeyError, TypeError, RuntimeError)):
        if model is JiraSyncRun:
            return "Jira returned incomplete data. Check the project and requested range before retrying.", None
        return "The page inventory changed or was incomplete. Retry to fetch the latest versions.", None
    return "Sync could not be saved. Check worker and API logs before retrying.", None


def _expired(run: AtlassianSyncRun, now: datetime) -> bool:
    return run.status == "running" and run.started_at <= now - RUN_TIMEOUT


def _utc(value: datetime | None) -> str | None:
    return value.replace(tzinfo=timezone.utc).isoformat() if value else None


def run_status(db: Session, model: RunModel, scope: str, *, enabled: bool = True) -> dict:
    runs = db.query(model).filter(model.scope == scope)
    latest = runs.order_by(model.id.desc())
    successful = latest.filter(model.status == "success").first()
    scheduled = latest.filter(model.next_run_at.isnot(None)).first()
    now = datetime.utcnow()
    history = []
    for run in latest.limit(20):
        expired = _expired(run, now)
        history.append({
            "id": run.id, "trigger": run.trigger, "retry_of": run.retry_of,
            "status": "failed" if expired else run.status,
            "started_at": _utc(run.started_at),
            "finished_at": _utc(run.started_at + RUN_TIMEOUT if expired else run.finished_at),
            "counts": run.counts,
            "error": INTERRUPTED if expired else run.error,
            "retry_after": _utc(run.retry_after) if run.retry_after and run.retry_after > now else None,
        })
    next_run = scheduled.next_run_at if enabled and scheduled else None
    return {
        "configured": True, "scope": scope, "enabled": enabled,
        "last_success_at": _utc(successful.finished_at) if successful else None,
        "next_run_at": _utc(next_run),
        "overdue": bool(next_run and next_run < now),
        "history": history,
    }


def begin_run(
    db: Session, model: RunModel, scope: str, *, scheduled: bool,
    retry_of: int | None, next_run_at: datetime | None,
) -> int:
    now = datetime.utcnow()
    latest = db.query(model).filter(
        model.scope == scope
    ).order_by(model.id.desc()).first()
    if latest and _expired(latest, now):
        latest.status = "failed"
        latest.active_scope = None
        latest.finished_at = latest.started_at + RUN_TIMEOUT
        latest.error = INTERRUPTED
        db.flush()
    if latest and (latest.status == "running" or (latest.retry_after and latest.retry_after > now)):
        message = (
            "A sync is already running for this source." if latest.status == "running"
            else "Wait for the provider rate limit to reset."
        )
        if next_run_at:
            latest.next_run_at = next_run_at
            db.commit()
        raise SyncConflict(message)
    if retry_of is not None and (
        not latest or latest.id != retry_of or latest.status not in {"failed", "partial"}
    ):
        raise SyncConflict("Only the latest failed or partial sync can be retried. Refresh the history.")
    run = model(
        scope=scope, active_scope=scope, status="running", started_at=now,
        trigger="retry" if retry_of else "scheduled" if scheduled else "manual",
        retry_of=retry_of, next_run_at=next_run_at,
    )
    db.add(run)
    try:
        db.flush()
        run_id = run.id
        db.commit()
    except IntegrityError:
        db.rollback()
        raise SyncConflict("A sync is already running for this source.") from None

    return run_id


def finish_run(
    db: Session, model: RunModel, run_id: int, *, counts: dict | None = None,
    warning: str | None = None, failure: Exception | None = None,
) -> None:
    error, retry_after = _failure(failure, model) if failure else (warning, None)
    owned = db.query(model).filter(model.id == run_id, model.active_scope.isnot(None))
    if not owned.update({
        "active_scope": None, "finished_at": datetime.utcnow(), "counts": counts,
        "status": "failed" if failure else "partial" if warning else "success",
        "error": error, "retry_after": retry_after,
    }, synchronize_session=False):
        raise SyncConflict("This run has expired. Refresh the history.")
