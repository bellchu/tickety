import os
import unittest
from datetime import datetime, timedelta
from uuid import uuid4

from sqlalchemy.orm import Session

from app.backend import directory_service, main
from app.backend.database import ExternalUserRecord, TicketRecord, UserRecord, engine


@unittest.skipUnless(
    engine.dialect.name == "postgresql" and os.getenv("TICKETY_REPORTING_PG_TESTS") == "true",
    "requires a migrated PostgreSQL test database",
)
class ReportingPostgresTests(unittest.TestCase):
    def setUp(self):
        connection = engine.connect()
        self.addCleanup(connection.close)
        transaction = connection.begin()
        self.addCleanup(transaction.rollback)
        self.db = Session(bind=connection, join_transaction_mode="rollback_only")
        self.addCleanup(self.db.close)
        self.key = str(uuid4())
        self.user = UserRecord(id=self.key, name=self.key, role="admin", is_active=True)
        self.db.add(self.user)
        self.db.flush()

    def test_directory_projection_and_page(self):
        self.db.add(ExternalUserRecord(
            id=self.key, external_id=self.key, provider="freshservice", name=self.key,
            user_type="agent", active=True,
        ))
        directory_service.ensure_directory_projection(self.db)
        page = directory_service.list_directory_people(self.db, search=self.key)
        self.assertEqual(page["total"], 2)
        self.assertEqual({item["user_id"] for item in page["items"]}, {None, self.key})

    def test_grouped_metrics_use_the_same_ticket_scope(self):
        now = datetime.utcnow()
        self.db.add(TicketRecord(
            id=self.key, category=self.key, subject="Test", assignee_id=self.key,
            created_at=now - timedelta(hours=2), resolved_at=now,
            resolution_due_at=now + timedelta(hours=1), status="Open",
        ))
        self.db.flush()
        filters = main.ReportFilters(
            start_at=now - timedelta(days=1), end_at=now, date_field="created",
            category=self.key, status=None, priority=None, assignee_id=None,
            source=None, ticket_type=None, resolution_state=None, sla_state=None,
        )
        summary = main.reports_summary(filters, self.db, self.user)
        self.assertEqual(summary.avg_resolution_hours, 2.0)
        for metric, expected in [("ticket_count", 1), ("avg_resolution_hours", 2), ("sla_compliance", 100)]:
            for group in ("category", "assignee"):
                with self.subTest(metric=metric, group=group):
                    result = main.reports_series(metric, group, filters, self.db, self.user)
                    self.assertEqual(result["labels"], [self.key])
                    self.assertEqual(result["values"], [expected])
                    self.assertEqual(result["counts"], [1])
