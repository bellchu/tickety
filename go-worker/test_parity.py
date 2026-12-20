import json
import os
import subprocess
import unittest
from datetime import datetime, timedelta
from pathlib import Path
from unittest.mock import patch

from sqlalchemy import create_engine
from sqlalchemy.orm import Session

from app.backend import intelligence, sync_worker
from app.backend.database import Base, TicketRecord, TicketStatusConfigRecord

NOW = datetime(2026, 12, 1, 12)
WORKER = Path(__file__).parent


class FrozenClock(datetime):
    @classmethod
    def utcnow(cls):
        return NOW


def timestamp(value):
    return value.isoformat() + "Z" if value is not None else None


def snapshot_row(ticket):
    return {
        "id": ticket.id,
        "updated_at": timestamp(ticket.updated_at),
        "created_at": timestamp(ticket.created_at),
        "external_created_at": timestamp(ticket.external_created_at),
        "escalation_risk_backfilled_at": timestamp(
            ticket.escalation_risk_backfilled_at
        ),
        "sla_paused_at": timestamp(ticket.sla_paused_at),
        "has_ai_reasoning": ticket.ai_reasoning is not None,
        "priority": ticket.priority,
        "sentiment": ticket.sentiment,
        "mood": ticket.mood,
        "complexity": ticket.complexity,
        "status": ticket.status,
        "workflow_status": ticket.workflow_status,
        "external_status": ticket.external_status,
    }


class WorkerParity(unittest.TestCase):
    def test_backfill_matches_python_across_sweeps(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        with (
            Session(engine) as db,
            patch.object(intelligence, "datetime", FrozenClock),
            patch.object(sync_worker, "datetime", FrozenClock),
            patch.dict(os.environ, {"AI_RISK_BACKFILL_PER_SWEEP": "25"}),
        ):
            db.add(
                TicketStatusConfigRecord(
                    name="K", label="Done", is_terminal=True, is_open=False
                )
            )
            for i in range(160):
                db.add(
                    TicketRecord(
                        id=f"INC-{i:03}",
                        subject="Offline fixture",
                        status=(
                            "Open",
                            "Escalated",
                            "k",
                            "K",
                            "Pending",
                            "Resolved",
                            "New",
                        )[i % 7],
                        created_at=NOW - timedelta(hours=i),
                        external_created_at=NOW - timedelta(hours=i // 2)
                        if i % 2
                        else None,
                        updated_at=NOW - timedelta(hours=i % 9),
                        priority=("P1", "P2", "P3", "Other")[i % 4],
                        mood=("satisfied", "critical", "Urgent", "concerned", None)[
                            i % 5
                        ],
                        sentiment=(
                            "Positive",
                            "Moderate",
                            "High-Impact",
                            "Business-Critical",
                            None,
                        )[i % 5],
                        complexity=i % 6,
                        workflow_status="On-Hold" if i % 13 == 0 else "Open",
                        sla_paused_at=NOW if i % 17 == 0 else None,
                        ai_reasoning=None if i % 11 == 0 else "",
                        escalation_risk_backfilled_at=NOW - timedelta(days=1)
                        if i % 19 == 0
                        else None,
                    )
                )
            db.commit()
            processed = set()
            for _ in range(8):
                tickets = (
                    db.query(TicketRecord)
                    .order_by(TicketRecord.updated_at, TicketRecord.id)
                    .all()
                )
                rows = [snapshot_row(t) for t in tickets]
                snapshot = {
                    "as_of": timestamp(NOW),
                    "terminal_statuses": ["K"],
                    "tickets": rows,
                }
                result = subprocess.run(
                    ["go", "run", "."],
                    cwd=WORKER,
                    input=json.dumps(snapshot),
                    text=True,
                    capture_output=True,
                    check=True,
                    timeout=90,
                )
                count = sync_worker._backfill_escalation_risk(db)
                expected = [
                    {
                        "id": t.id,
                        "escalation_risk": t.escalation_risk,
                        "escalation_risk_backfilled_at": timestamp(
                            t.escalation_risk_backfilled_at
                        ),
                    }
                    for t, row in zip(tickets, rows, strict=True)
                    if row["escalation_risk_backfilled_at"] is None
                    and t.escalation_risk_backfilled_at
                ]
                self.assertEqual(len(expected), count)
                self.assertEqual(json.loads(result.stdout), expected)
                if not count:
                    break
                self.assertTrue(processed.isdisjoint(item["id"] for item in expected))
                processed.update(item["id"] for item in expected)
            self.assertEqual(count, 0)
            self.assertGreater(len(processed), 75)


class OverviewParity(unittest.TestCase):
    def test_authenticated_overview_uses_go(self):
        import tempfile

        from test_ai_interface_security import ProductionAIRouteAuthorizationTests

        from app.backend import go_risk

        case = ProductionAIRouteAuthorizationTests(
            "test_intelligence_overview_returns_bounded_exact_unassigned_evidence"
        )
        with tempfile.TemporaryDirectory() as directory:
            binary = Path(directory) / "tickety-risk"
            subprocess.run(
                ["go", "build", "-o", binary, "."], cwd=WORKER, check=True, timeout=90
            )
            with (
                patch.object(go_risk, "_BINARY", str(binary)),
                patch.dict(os.environ, {"TICKETY_GO_RISK": "1"}),
            ):
                case.setUp()
                try:
                    case.test_intelligence_overview_returns_bounded_exact_unassigned_evidence()
                    response = case.client.get("/intelligence/overview?window_days=30")
                    self.assertEqual(response.status_code, 200)
                    self.assertEqual(response.json()["risk_engine"], "go")
                    with patch.object(go_risk, "_BINARY", str(binary) + ".missing"):
                        self.assertEqual(
                            case.client.get("/intelligence/overview").status_code, 503
                        )
                finally:
                    case.tearDown()
                    case.doCleanups()
