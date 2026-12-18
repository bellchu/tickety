from datetime import datetime

from sqlalchemy.orm import Session

from .. import settings
from ..database import ConfluenceSyncRun
from .atlassian_runs import begin_run, finish_run, run_status
from .confluence import configured_scope, reconcile_pages


def sync_status(db: Session) -> dict:
    enabled = settings.get_bool("CONFLUENCE_SYNC_ENABLED", default=True)
    try:
        scope = configured_scope()
    except ValueError:
        return {"configured": False, "enabled": enabled, "history": []}
    return run_status(db, ConfluenceSyncRun, scope, enabled=enabled)


async def import_pages(
    db: Session, author_id: str | None = None, *,
    retry_of: int | None = None, next_run_at: datetime | None = None,
) -> dict[str, int]:
    scope = configured_scope()
    run_id = begin_run(
        db, ConfluenceSyncRun, scope, scheduled=author_id is None,
        retry_of=retry_of, next_run_at=next_run_at,
    )
    try:
        counts = await reconcile_pages(db, scope, author_id)
        invalid = counts["invalid"]
        warning = f"{invalid} empty or invalid pages skipped. Check page content and size." if invalid else None
        finish_run(db, ConfluenceSyncRun, run_id, counts=counts, warning=warning)
        db.commit()
        return counts
    except Exception as exc:
        db.rollback()
        finish_run(db, ConfluenceSyncRun, run_id, failure=exc)
        db.commit()
        raise
