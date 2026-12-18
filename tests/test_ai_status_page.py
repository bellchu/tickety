import unittest

import httpx
from datetime import datetime, timedelta, timezone
from types import SimpleNamespace
from unittest.mock import patch

from fastapi.testclient import TestClient
from sqlalchemy import create_engine, event
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.backend import main
from app.backend.database import (
    Base,
    LLMCallRecord,
    LLMProviderCooldownRecord,
    SessionRecord,
    SyncStateRecord,
    TicketAuditLogRecord,
    TicketRecord,
    UserRecord,
    get_db,
)


class AIStatusPageApiTests(unittest.TestCase):
    def setUp(self):
        self.engine = create_engine(
            "sqlite://",
            connect_args={"check_same_thread": False},
            poolclass=StaticPool,
        )
        Base.metadata.create_all(self.engine)
        self.session_factory = sessionmaker(bind=self.engine)
        self.now = datetime.utcnow().replace(microsecond=0)
        with self.session_factory() as db:
            db.add_all([
                UserRecord(
                    id="status-admin",
                    name="Status Admin",
                    role="admin",
                    is_active=True,
                ),
                UserRecord(
                    id="status-agent",
                    name="Status Agent",
                    role="agent",
                    is_active=True,
                ),
                SessionRecord(
                    token="status-admin-session",
                    user_id="status-admin",
                    expires_at=self.now + timedelta(hours=1),
                ),
                SessionRecord(
                    token="status-agent-session",
                    user_id="status-agent",
                    expires_at=self.now + timedelta(hours=1),
                ),
            ])
            db.add_all([
                TicketRecord(id="not-analyzed", subject="No AI task", ai_status=None),
                TicketRecord(
                    id="queued-ready",
                    subject="Ready queue item",
                    ai_status="queued",
                    ai_requested_artifacts="triage,summary,untrusted-artifact",
                    ai_attempts=1,
                    updated_at=self.now - timedelta(minutes=30),
                ),
                TicketRecord(
                    id="queued-retry",
                    subject="Capacity retry",
                    ai_status="queued",
                    ai_requested_artifacts="resolution",
                    ai_next_attempt_at=self.now + timedelta(minutes=5),
                    ai_error="resolution:provider_capacity",
                ),
                TicketRecord(
                    id="running-active",
                    subject="Active analysis",
                    ai_status="running",
                    ai_started_at=self.now - timedelta(seconds=20),
                    ai_lease_expires_at=self.now + timedelta(minutes=2),
                ),
                TicketRecord(
                    id="running-expired",
                    subject="Interrupted analysis",
                    ai_status="running",
                    ai_started_at=self.now - timedelta(minutes=10),
                    ai_lease_expires_at=self.now - timedelta(minutes=5),
                ),
                TicketRecord(
                    id="complete",
                    subject="Full analysis complete",
                    ai_status="completed",
                    ai_model="foundry/deployment-a",
                    ai_generated_at=self.now - timedelta(hours=1),
                ),
                TicketRecord(
                    id="triage-complete",
                    subject="Triage complete",
                    ai_status="triage_completed",
                    ai_generated_at=self.now - timedelta(hours=2),
                ),
                TicketRecord(
                    id="partial",
                    subject="Partial artifacts",
                    ai_status="partial",
                    ai_error="summary:timeout",
                ),
                TicketRecord(
                    id="stale",
                    subject="Changed ticket",
                    ai_status="legacy_stale",
                ),
                TicketRecord(
                    id="dead-letter",
                    subject="Retries exhausted",
                    ai_status="dead_letter",
                    ai_requested_artifacts="route",
                    ai_attempts=3,
                    ai_error="provider token=fixture-secret-provider-token failed",
                ),
                TicketRecord(
                    id="closed-paused",
                    subject="Historical closed task",
                    status="Closed",
                    ai_status="paused",
                    ai_error="automatic_scope_excluded",
                ),
            ])
            db.add(SyncStateRecord(
                binding_id="binding-status",
                provider="freshservice",
                last_status="error",
                last_error="sync_failed:RuntimeError",
                run_finished_at=self.now - timedelta(minutes=1),
            ))
            db.add_all([
                LLMCallRecord(
                    provider="foundry",
                    model="deployment-a",
                    task="TriageAnalysis",
                    status="success",
                    attempts=1,
                    latency_ms=420,
                    total_tokens=120,
                    created_at=self.now - timedelta(minutes=3),
                ),
                LLMCallRecord(
                    provider="foundry",
                    model="deployment-a",
                    task="TicketSummary",
                    status="attempt_failed",
                    attempts=2,
                    latency_ms=800,
                    total_tokens=40,
                    error_code="provider_capacity",
                    created_at=self.now - timedelta(minutes=2),
                ),
                LLMCallRecord(
                    provider="foundry",
                    model="deployment-a",
                    task="TicketResolution",
                    status="capacity_deferred",
                    attempts=1,
                    latency_ms=5,
                    total_tokens=0,
                    error_code="provider_capacity",
                    created_at=self.now - timedelta(minutes=1),
                ),
                LLMProviderCooldownRecord(
                    provider="foundry",
                    reason="reserved_tokens_day_exhausted",
                    retry_at=self.now + timedelta(hours=2),
                    updated_at=self.now,
                ),
            ])
            db.commit()

        def override_db():
            db = self.session_factory()
            try:
                yield db
            finally:
                db.close()

        main.app.dependency_overrides[get_db] = override_db
        self.auth_middleware_patch = patch.object(
            main,
            "_auth_required_for_request",
            return_value=False,
        )
        self.auth_middleware_patch.start()
        self.production_mode_patch = patch.object(
            main.settings_module,
            "is_production_mode",
            return_value=False,
        )
        self.production_mode_patch.start()
        self.session_local_patch = patch.object(main, "SessionLocal", self.session_factory)
        self.session_local_patch.start()
        self.client = TestClient(main.app)
        self.client.cookies.set(main.SESSION_COOKIE, "status-admin-session")
        self.headers = {"Origin": "http://testserver"}

    def tearDown(self):
        self.session_local_patch.stop()
        self.production_mode_patch.stop()
        self.auth_middleware_patch.stop()
        main.app.dependency_overrides.clear()
        self.engine.dispose()

    def test_status_combines_queue_health_tasks_and_prompt_free_call_telemetry(self):
        with patch.object(
            main.settings_module,
            "automation_enabled",
            side_effect=lambda key, *_args: key == "AUTO_TRIAGE_ENABLED",
        ):
            response = self.client.get("/admin/settings/ai-status", headers=self.headers)

        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["queue"]["total_tickets"], 11)
        self.assertEqual(payload["queue"]["not_analyzed"], 1)
        self.assertEqual(payload["queue"]["not_applicable"], 1)
        self.assertEqual(payload["queue"]["queued"], 2)
        self.assertEqual(payload["queue"]["queued_ready"], 1)
        self.assertEqual(payload["queue"]["retry_scheduled"], 1)
        self.assertEqual(payload["queue"]["running_active"], 1)
        self.assertEqual(payload["queue"]["lease_expired"], 1)
        self.assertEqual(payload["queue"]["completed"], 2)
        self.assertEqual(payload["queue"]["attention"], 4)
        self.assertIsInstance(payload["active_routing_backlog_enabled"], bool)
        self.assertEqual(payload["total_tasks"], 11)

        tasks = {task["ticket_id"]: task for task in payload["tasks"]}
        self.assertEqual(tasks["queued-retry"]["lifecycle"], "retry_scheduled")
        self.assertEqual(tasks["running-active"]["lifecycle"], "running")
        self.assertEqual(tasks["running-expired"]["lifecycle"], "lease_expired")
        self.assertEqual(tasks["triage-complete"]["lifecycle"], "completed")
        self.assertEqual(tasks["closed-paused"]["lifecycle"], "not_applicable")
        self.assertEqual(
            tasks["queued-ready"]["requested_artifacts"],
            ["summary", "triage"],
        )
        self.assertEqual(tasks["dead-letter"]["error_code"], "legacy_error")
        self.assertNotIn("fixture-secret-provider-token", response.text)

        self.assertEqual(payload["calls_24h"]["calls"], 3)
        self.assertEqual(payload["calls_24h"]["successful"], 1)
        self.assertEqual(payload["calls_24h"]["failed_attempts"], 1)
        self.assertEqual(payload["calls_24h"]["deferred"], 1)
        self.assertEqual(payload["calls_24h"]["total_tokens"], 160)
        self.assertEqual(len(payload["recent_calls"]), 2)
        self.assertEqual(payload["provider_cooldown"]["provider"], "foundry")
        self.assertEqual(
            payload["provider_cooldown"]["reason"],
            "reserved_tokens_day_exhausted",
        )
        self.assertEqual(
            [feature["enabled"] for feature in payload["automation"]],
            [True, False, False, False, False],
        )

    def test_successful_legacy_sync_counts_as_an_active_source(self):
        with self.session_factory() as db:
            db.add(SyncStateRecord(
                binding_id="legacy",
                provider="freshservice",
                last_status="success",
                last_synced_at=self.now,
                automatic_ai_enabled=True,
                automatic_ai_generation=1,
                automatic_ai_cutover_at=self.now,
                automatic_ai_enabled_at=self.now,
            ))
            db.commit()

        response = self.client.get("/admin/settings/ai-status", headers=self.headers)

        self.assertEqual(response.status_code, 200, response.text)
        payload = response.json()
        self.assertEqual(payload["active_integration_bindings"], 1)
        self.assertEqual(payload["automatic_ai_bindings"], 1)

    def test_status_uses_one_ticket_scan_for_all_queue_metrics(self):
        ticket_selects = []

        def capture(_connection, _cursor, statement, _parameters, _context, _many):
            normalized = " ".join(statement.lower().split())
            if normalized.startswith("select") and " from tickets" in normalized:
                ticket_selects.append(normalized)

        event.listen(self.engine, "before_cursor_execute", capture)
        try:
            with patch.object(main.settings_module, "automation_enabled", return_value=False):
                response = self.client.get(
                    "/admin/settings/ai-status",
                    headers=self.headers,
                )
        finally:
            event.remove(self.engine, "before_cursor_execute", capture)

        self.assertEqual(response.status_code, 200, response.text)
        # One conditional aggregate, one filtered total, and one bounded page.
        self.assertLessEqual(len(ticket_selects), 3, ticket_selects)
        self.assertFalse(any(
            statement.startswith("select count(*)")
            and "from (select tickets." in statement
            for statement in ticket_selects
        ), ticket_selects)

    def test_admin_can_explicitly_reveal_bounded_redacted_diagnostics(self):
        partial = self.client.get(
            "/admin/settings/ai-status/partial/diagnostics",
            headers=self.headers,
        )
        self.assertEqual(partial.status_code, 200, partial.text)
        self.assertEqual(partial.headers["cache-control"], "no-store")
        self.assertEqual(partial.json()["entries"][0]["message"], "summary:timeout")

        secret = self.client.get(
            "/admin/settings/ai-status/dead-letter/diagnostics",
            headers=self.headers,
        )
        self.assertEqual(secret.status_code, 200, secret.text)
        self.assertIn("[secret]", secret.json()["entries"][0]["message"])
        self.assertNotIn("fixture-secret-provider-token", secret.text)

        sync = self.client.get(
            "/admin/settings/status/diagnostics",
            params={"area": "sync"},
            headers=self.headers,
        )
        self.assertEqual(sync.status_code, 200, sync.text)
        self.assertEqual(sync.json()["entries"][0]["message"], "sync_failed:RuntimeError")

        ai = self.client.get(
            "/admin/settings/status/diagnostics",
            params={"area": "ai"},
            headers=self.headers,
        )
        self.assertEqual(ai.status_code, 200, ai.text)
        self.assertTrue(ai.json()["entries"])
        self.assertNotIn("fixture-secret-provider-token", ai.text)
        self.assertNotIn("capacity_deferred", ai.text)

    def test_ai_diagnostics_only_show_current_unresolved_provider_outcomes(self):
        with self.session_factory() as db:
            db.add_all([
                LLMCallRecord(
                    provider="foundry",
                    model="deployment-a",
                    task="TicketSummary",
                    status="success",
                    attempts=3,
                    created_at=self.now - timedelta(minutes=1),
                ),
                LLMCallRecord(
                    provider="custom",
                    model="retired-model",
                    task="TriageAnalysis",
                    status="attempt_failed",
                    attempts=1,
                    error_code="provider_unavailable",
                    created_at=self.now,
                ),
                LLMCallRecord(
                    provider="foundry",
                    model="deployment-a",
                    task="ResolutionAnalysis",
                    status="attempt_failed",
                    attempts=1,
                    error_code="timeout",
                    created_at=self.now,
                ),
            ])
            db.commit()

        with patch.object(main.engine, "llm", SimpleNamespace(provider="foundry")):
            response = self.client.get(
                "/admin/settings/status/diagnostics",
                params={"area": "ai"},
                headers=self.headers,
            )

        self.assertEqual(response.status_code, 200, response.text)
        sources = [entry["source"] for entry in response.json()["entries"]]
        self.assertIn("llm:foundry:ResolutionAnalysis", sources)
        self.assertNotIn("llm:foundry:TicketSummary", sources)
        self.assertFalse(any(source.startswith("llm:custom:") for source in sources))

    def test_operational_views_and_search_are_bounded_server_side(self):
        attention = self.client.get(
            "/admin/settings/ai-status",
            params={"view": "attention", "limit": 2},
            headers=self.headers,
        )
        self.assertEqual(attention.status_code, 200, attention.text)
        self.assertEqual(attention.json()["total_tasks"], 4)
        self.assertEqual(len(attention.json()["tasks"]), 2)

        active = self.client.get(
            "/admin/settings/ai-status",
            params={"view": "active", "search": "Capacity retry"},
            headers=self.headers,
        )
        self.assertEqual(active.status_code, 200, active.text)
        self.assertEqual(active.json()["total_tasks"], 1)
        self.assertEqual(active.json()["tasks"][0]["ticket_id"], "queued-retry")

        scheduled = self.client.get(
            "/admin/settings/ai-status",
            params={"view": "retry_scheduled"},
            headers=self.headers,
        )
        self.assertEqual(scheduled.status_code, 200, scheduled.text)
        self.assertEqual(scheduled.json()["total_tasks"], 1)
        self.assertEqual(scheduled.json()["tasks"][0]["ticket_id"], "queued-retry")

        historical = self.client.get(
            "/admin/settings/ai-status",
            params={"view": "not_applicable"},
            headers=self.headers,
        )
        self.assertEqual(historical.status_code, 200, historical.text)
        self.assertEqual(historical.json()["total_tasks"], 1)
        self.assertEqual(
            historical.json()["tasks"][0]["lifecycle"], "not_applicable"
        )

        for params in ({"view": "arbitrary"}, {"limit": 101}, {"offset": -1}):
            with self.subTest(params=params):
                self.assertEqual(
                    self.client.get(
                        "/admin/settings/ai-status",
                        params=params,
                        headers=self.headers,
                    ).status_code,
                    422,
                )

    def test_admin_can_clear_reschedule_and_resume_a_scheduled_retry(self):
        with self.session_factory() as db:
            db.add(TicketRecord(
                id="paused-needs-attention",
                subject="Unexpected paused task",
                ai_status="paused",
                ai_error="automatic_scope_excluded",
            ))
            db.commit()

        cleared = self.client.post(
            "/admin/settings/ai-status/retries/clear",
            headers=self.headers,
        )
        self.assertEqual(cleared.status_code, 200, cleared.text)
        self.assertEqual(cleared.json()["action"], "clear")
        self.assertEqual(cleared.json()["affected"], 1)
        self.assertIsNotNone(cleared.json()["dispatch_blocked_until"])

        with self.session_factory() as db:
            ticket = db.get(TicketRecord, "queued-retry")
            self.assertEqual(ticket.ai_status, "paused")
            self.assertIsNone(ticket.ai_next_attempt_at)
            self.assertEqual(ticket.ai_requested_artifacts, "resolution")
            self.assertEqual(ticket.ai_error, "operator_retry_queue_cleared")
            audit = db.query(TicketAuditLogRecord).filter(
                TicketAuditLogRecord.ticket_id == "queued-retry",
                TicketAuditLogRecord.field == "ai_retry_schedule",
            ).one()
            self.assertEqual(audit.changed_by, "Status Admin")
            self.assertEqual(audit.new_value, "paused:queue_cleared")

        status_after_clear = self.client.get(
            "/admin/settings/ai-status",
            headers=self.headers,
        )
        self.assertEqual(status_after_clear.status_code, 200, status_after_clear.text)
        self.assertEqual(status_after_clear.json()["queue"]["retry_scheduled"], 0)
        self.assertEqual(status_after_clear.json()["queue"]["paused"], 1)
        self.assertEqual(status_after_clear.json()["queue"]["attention"], 5)
        cleared_task = next(
            task
            for task in status_after_clear.json()["tasks"]
            if task["ticket_id"] == "queued-retry"
        )
        self.assertIsNone(cleared_task["error_code"])

        cleared_diagnostics = self.client.get(
            "/admin/settings/ai-status/queued-retry/diagnostics",
            headers=self.headers,
        )
        self.assertEqual(cleared_diagnostics.status_code, 200, cleared_diagnostics.text)
        self.assertEqual(cleared_diagnostics.json()["entries"], [])

        global_diagnostics = self.client.get(
            "/admin/settings/status/diagnostics",
            params={"area": "ai"},
            headers=self.headers,
        )
        self.assertEqual(global_diagnostics.status_code, 200, global_diagnostics.text)
        diagnostic_sources = {
            entry["source"] for entry in global_diagnostics.json()["entries"]
        }
        self.assertNotIn("ticket:queued-retry", diagnostic_sources)
        self.assertIn("ticket:paused-needs-attention", diagnostic_sources)
        self.assertNotIn("ticket:closed-paused", diagnostic_sources)

        attention_after_clear = self.client.get(
            "/admin/settings/ai-status",
            params={"view": "attention"},
            headers=self.headers,
        )
        self.assertEqual(attention_after_clear.status_code, 200, attention_after_clear.text)
        attention_ids = {
            task["ticket_id"] for task in attention_after_clear.json()["tasks"]
        }
        self.assertNotIn("queued-retry", attention_ids)
        self.assertIn("paused-needs-attention", attention_ids)

        scheduled_at = (self.now + timedelta(hours=4)).replace(tzinfo=timezone.utc)
        rescheduled = self.client.put(
            "/admin/settings/ai-status/queued-retry/retry-schedule",
            json={"scheduled_at": scheduled_at.isoformat()},
            headers=self.headers,
        )
        self.assertEqual(rescheduled.status_code, 200, rescheduled.text)
        self.assertEqual(rescheduled.json()["action"], "reschedule")
        with self.session_factory() as db:
            ticket = db.get(TicketRecord, "queued-retry")
            self.assertEqual(ticket.ai_status, "queued")
            self.assertEqual(ticket.ai_next_attempt_at, scheduled_at.replace(tzinfo=None))
            self.assertIsNone(ticket.ai_error)

        retried = self.client.post(
            "/admin/settings/ai-status/queued-retry/retry-now",
            headers=self.headers,
        )
        self.assertEqual(retried.status_code, 200, retried.text)
        self.assertEqual(retried.json()["action"], "retry_now")
        with self.session_factory() as db:
            ticket = db.get(TicketRecord, "queued-retry")
            self.assertEqual(ticket.ai_status, "queued")
            self.assertIsNone(ticket.ai_next_attempt_at)
            self.assertEqual(ticket.ai_requested_artifacts, "resolution")
            self.assertEqual(
                db.query(TicketAuditLogRecord).filter(
                    TicketAuditLogRecord.ticket_id == "queued-retry",
                    TicketAuditLogRecord.field == "ai_retry_schedule",
                ).count(),
                3,
            )

    def test_admin_can_explicitly_retry_one_exhausted_task(self):
        retried = self.client.post(
            "/admin/settings/ai-status/dead-letter/retry-now",
            headers=self.headers,
        )

        self.assertEqual(retried.status_code, 200, retried.text)
        self.assertEqual(retried.json()["action"], "retry_now")
        self.assertEqual(retried.json()["ticket_id"], "dead-letter")
        with self.session_factory() as db:
            ticket = db.get(TicketRecord, "dead-letter")
            self.assertEqual(ticket.ai_status, "queued")
            self.assertEqual(ticket.ai_attempts, 0)
            self.assertEqual(ticket.ai_requested_artifacts, "route")
            self.assertIsNone(ticket.ai_next_attempt_at)
            self.assertIsNone(ticket.ai_error)
            audit = db.query(TicketAuditLogRecord).filter(
                TicketAuditLogRecord.ticket_id == "dead-letter",
                TicketAuditLogRecord.field == "ai_retry_schedule",
            ).one()
            self.assertEqual(audit.old_value, "dead_letter:3_attempts")
            self.assertEqual(audit.new_value, "ready:attempts_reset")

        self.client.cookies.set(main.SESSION_COOKIE, "status-agent-session")
        forbidden = self.client.post(
            "/admin/settings/ai-status/dead-letter/retry-now",
            headers=self.headers,
        )
        self.assertEqual(forbidden.status_code, 403)

    def test_admin_can_make_all_scheduled_retries_ready(self):
        with self.session_factory() as db:
            db.add(TicketRecord(
                id="queued-retry-second",
                subject="Second delayed retry",
                ai_status="queued",
                ai_requested_artifacts="summary",
                ai_next_attempt_at=self.now + timedelta(hours=3),
            ))
            db.commit()

        response = self.client.post(
            "/admin/settings/ai-status/retries/retry-now",
            headers=self.headers,
        )
        self.assertEqual(response.status_code, 200, response.text)
        self.assertEqual(response.json()["action"], "retry_all_now")
        self.assertEqual(response.json()["affected"], 2)
        with self.session_factory() as db:
            for ticket_id in ("queued-retry", "queued-retry-second"):
                ticket = db.get(TicketRecord, ticket_id)
                self.assertEqual(ticket.ai_status, "queued")
                self.assertIsNone(ticket.ai_next_attempt_at)

    def test_retry_controls_reject_invalid_targets_and_times(self):
        past = self.client.put(
            "/admin/settings/ai-status/queued-retry/retry-schedule",
            json={"scheduled_at": (self.now - timedelta(minutes=1)).isoformat()},
            headers=self.headers,
        )
        too_far = self.client.put(
            "/admin/settings/ai-status/queued-retry/retry-schedule",
            json={"scheduled_at": (self.now + timedelta(days=366)).isoformat()},
            headers=self.headers,
        )
        completed = self.client.post(
            "/admin/settings/ai-status/complete/retry-now",
            headers=self.headers,
        )
        self.assertEqual(past.status_code, 422, past.text)
        self.assertEqual(too_far.status_code, 422, too_far.text)
        self.assertEqual(completed.status_code, 409, completed.text)

    def test_atlassian_connection_admin_previews_without_saving(self):
        from app.backend.database import JiraSyncRun, ConfluenceSyncRun, SettingsRecord

        client = httpx.AsyncClient
        calls = []

        def handler(request):
            calls.append(request.url.path)
            self.assertEqual(request.url.host, "preview.atlassian.net")
            payloads = {
                "/rest/api/3/myself": {"accountId": "reader"},
                "/rest/api/3/project/NEW": {"key": "NEW"},
                "/rest/api/3/search/jql": {"issues": []},
            }
            if request.url.path in payloads:
                return httpx.Response(200, json=payloads[request.url.path])
            return httpx.Response(401, text="provider-secret")

        with patch.object(httpx, "AsyncClient", side_effect=lambda **opts: client(
            transport=httpx.MockTransport(handler), **opts
        )):
            form = {"site": "preview.atlassian.net", "target": "NEW",
                    "email": "preview@example.org", "token": "unsaved-secret"}
            jira = "/admin/settings/atlassian/jira/test-connection"
            wiki = "/admin/settings/atlassian/confluence/test-connection"
            result = self.client.post(jira, headers=self.headers, json=form)
            self.assertEqual(result.status_code, 200)
            self.assertEqual(result.json(), {"site": form["site"], "target": "NEW"})
            self.assertEqual(len(calls), 3)
            invalid = self.client.post(wiki, headers=self.headers, json=form)
            self.assertEqual(invalid.status_code, 422)
            self.assertIn("numeric", invalid.text)
            self.assertNotIn("unsaved-secret", invalid.text)
            self.assertEqual(len(calls), 3)
            denied = self.client.post(wiki, headers=self.headers, json={**form, "target": "51"})
            self.assertEqual(denied.status_code, 502)
            self.assertIn("credentials", denied.text)
            self.assertNotIn("provider-secret", denied.text)
            self.client.cookies.set(main.SESSION_COOKIE, "status-agent-session")
            for path in (jira, wiki):
                self.assertEqual(self.client.post(path, headers=self.headers, json=form).status_code, 403)
            self.assertEqual(len(calls), 4)
        with self.session_factory() as db:
            for model in (JiraSyncRun, ConfluenceSyncRun, SettingsRecord):
                self.assertEqual(db.query(model).count(), 0)

    def test_jira_history_and_retry_require_admin(self):
        with patch.dict("os.environ", {
            "ITSM_PROVIDER": "jira", "JIRA_BASE_URL": "https://team.atlassian.net",
            "JIRA_PROJECT_KEY": "IT", "JIRA_EMAIL": "reader@example.org", "JIRA_API_TOKEN": "private-token",
        }):
            response = self.client.get("/admin/jira/sync", headers=self.headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["scope"], "team.atlassian.net/IT")
            self.assertNotIn("private-token", response.text)
            from app.backend.integrations import sync

            responses = [
                httpx.Response(401, text="private provider error"),
                httpx.Response(200, json={"issues": [], "isLast": True}),
            ]
            async_client = httpx.AsyncClient
            transport = httpx.MockTransport(lambda request: responses.pop(0))
            with (
                patch.object(sync, "SessionLocal", self.session_factory),
                patch.object(httpx, "AsyncClient", side_effect=lambda **opts: async_client(transport=transport, **opts)),
            ):
                first = self.client.post("/admin/jira/sync", headers=self.headers)
                self.assertEqual(first.json()["errors"], 1)
                history = self.client.get("/admin/jira/sync", headers=self.headers).json()["history"]
                self.assertEqual(history[0]["status"], "failed")
                self.assertNotIn("private provider error", str(history))
                retry = f"/admin/jira/sync?retry_of={history[0]['id']}"
                self.assertEqual(self.client.post(retry, headers=self.headers).json()["errors"], 0)
                self.assertEqual(self.client.post(retry, headers=self.headers).status_code, 409)
            self.client.cookies.set(main.SESSION_COOKIE, "status-agent-session")
            self.assertEqual(self.client.get("/admin/jira/sync", headers=self.headers).status_code, 403)
            self.assertEqual(self.client.post("/admin/jira/sync?retry_of=5", headers=self.headers).status_code, 403)

    def test_confluence_sync_status_and_retry_require_admin(self):
        with patch.dict("os.environ", {
            "CONFLUENCE_BASE_URL": "https://team.atlassian.net",
            "CONFLUENCE_EMAIL": "reader@example.org",
            "CONFLUENCE_API_TOKEN": "private-token",
            "CONFLUENCE_SPACE_ID": "51",
        }):
            response = self.client.get("/admin/confluence/sync", headers=self.headers)
            self.assertEqual(response.status_code, 200)
            self.assertEqual(response.json()["history"], [])
            self.assertNotIn("private-token", response.text)
            stale_retry = self.client.post("/kb/confluence/import?retry_of=5", headers=self.headers)
            self.assertEqual(stale_retry.status_code, 409)
            self.client.cookies.set(main.SESSION_COOKIE, "status-agent-session")
            self.assertEqual(self.client.get("/admin/confluence/sync", headers=self.headers).status_code, 403)
            self.assertEqual(self.client.post(
                "/kb/confluence/import?retry_of=5", headers=self.headers
            ).status_code, 403)

    def test_status_requires_an_administrator(self):
        self.client.cookies.set(main.SESSION_COOKIE, "status-agent-session")

        response = self.client.get("/admin/settings/ai-status", headers=self.headers)

        self.assertEqual(response.status_code, 403)
        diagnostic = self.client.get(
            "/admin/settings/status/diagnostics",
            params={"area": "ai"},
            headers=self.headers,
        )
        self.assertEqual(diagnostic.status_code, 403)
        for method, path, body in (
            ("post", "/admin/settings/ai-status/retries/clear", None),
            ("post", "/admin/settings/ai-status/retries/retry-now", None),
            ("post", "/admin/settings/ai-status/queued-retry/retry-now", None),
            (
                "put",
                "/admin/settings/ai-status/queued-retry/retry-schedule",
                {"scheduled_at": (self.now + timedelta(hours=1)).isoformat()},
            ),
        ):
            with self.subTest(path=path):
                response = getattr(self.client, method)(
                    path,
                    json=body,
                    headers=self.headers,
                )
                self.assertEqual(response.status_code, 403, response.text)


if __name__ == "__main__":
    unittest.main()
