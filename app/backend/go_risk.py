import asyncio
import json
from datetime import UTC, datetime

from .database import TicketRecord

_BINARY = "/usr/local/bin/tickety-risk"


def _utc(value: object) -> str | None:
    if value is None:
        return None
    if not isinstance(value, datetime):
        raise TypeError("Invalid ticket timestamp")
    if value.tzinfo is None:
        value = value.replace(tzinfo=UTC)
    return value.astimezone(UTC).isoformat()


async def score_active(
    tickets: dict[str, TicketRecord], now: datetime, terminals: set[str]
) -> dict[str, int]:
    payload = {
        "as_of": _utc(now),
        "terminal_statuses": sorted(terminals),
        "tickets": [
            {
                "id": key,
                "priority": ticket.priority,
                "status": ticket.status,
                "workflow_status": ticket.workflow_status,
                "external_status": ticket.external_status,
                "created_at": _utc(ticket.created_at),
                "external_created_at": _utc(ticket.external_created_at),
                "sla_paused_at": _utc(ticket.sla_paused_at),
                "complexity": ticket.complexity,
                "sentiment": ticket.sentiment,
                "mood": ticket.mood,
            }
            for key, ticket in tickets.items()
        ],
    }
    process = await asyncio.create_subprocess_exec(
        _BINARY,
        "score",
        env={"GOMAXPROCS": "1"},
        stdin=asyncio.subprocess.PIPE,
        stdout=asyncio.subprocess.PIPE,
        stderr=asyncio.subprocess.DEVNULL,
    )
    try:
        async with asyncio.timeout(3):
            stdout, _ = await process.communicate(json.dumps(payload).encode())
    finally:
        if process.returncode is None:
            try:
                process.kill()
            except ProcessLookupError:
                pass
            await process.wait()
    if process.returncode:
        raise ValueError("Risk worker rejected batch")
    scores = json.loads(stdout)
    if (
        not isinstance(scores, dict)
        or scores.keys() != tickets.keys()
        or any(
            type(score) is not int or not 0 <= score <= 100 for score in scores.values()
        )
    ):
        raise ValueError("Invalid risk scores")
    return scores
