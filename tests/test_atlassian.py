import asyncio
import json
import os
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import MagicMock, patch

import httpx
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.backend.database import (
    Base, ExternalConversationRecord, KbArticleRecord, SyncStateRecord, TicketRecord,
)
from app.backend.integrations import registry, sync
from app.backend.integrations.atlassian import cloud_host
from app.backend.integrations.confluence_runs import import_pages, sync_status
from app.backend.integrations.atlassian_runs import SyncConflict


class AtlassianTests(unittest.TestCase):
    def setUp(self):
        engine = create_engine("sqlite://")
        self.addCleanup(engine.dispose)
        Base.metadata.create_all(engine)
        self.sessions = sessionmaker(bind=engine)
        self.db = self.sessions()
        self.addCleanup(self.db.close)
        self.enterContext(patch.dict(os.environ, {
            "APP_MODE": "production",
            "ITSM_PROVIDER": "jira",
            "JIRA_BASE_URL": "https://team.atlassian.net",
            "JIRA_EMAIL": "reader@example.org",
            "JIRA_PROJECT_KEY": "IT",
            "JIRA_API_TOKEN": "test",
            "CONFLUENCE_BASE_URL": "https://team.atlassian.net/wiki",
            "CONFLUENCE_EMAIL": "reader@example.org",
            "CONFLUENCE_API_TOKEN": "test",
            "CONFLUENCE_SPACE_ID": "51",
        }))
        self.enterContext(patch.object(sync, "SessionLocal", self.sessions))

    def transport(self, handler):
        client = httpx.AsyncClient
        self.enterContext(patch.object(
            httpx, "AsyncClient",
            side_effect=lambda **kwargs: client(transport=httpx.MockTransport(handler), **kwargs),
        ))

    def test_cloud_origins(self):
        for invalid in ("http://team.atlassian.net", "team.atlassian.net@evil.org",
                        "attacker.org", "team.atlassian.net/path", "team.atlassian.net.evil.org"):
            with self.subTest(invalid=invalid), self.assertRaises(ValueError):
                cloud_host(invalid)

    def test_jira_production_sync_and_history(self):
        adapter = registry.get_adapter()
        requests = []

        def handler(request):
            self.assertEqual(request.url.host, "team.atlassian.net")
            self.assertIn("authorization", request.headers)
            if request.method == "GET":
                self.assertEqual(request.url.path, "/rest/api/3/issue/IT-1/comment")
                return httpx.Response(200, json={"total": 1, "comments": [
                    {"id": "9", "body": adapter.text_to_adf("Reply"), "visibility": {"type": "role"}},
                ]})
            self.assertEqual(request.url.path, "/rest/api/3/search/jql")
            payload = json.loads(request.content)
            requests.append(payload)
            if payload.get("nextPageToken") == "next":
                return httpx.Response(200, json={"issues": [], "isLast": True})
            return httpx.Response(200, json={"nextPageToken": "next", "issues": [
                {"key": "IT-1", "fields": {
                    "summary": "Printer", "description": adapter.text_to_adf("No ink"),
                    "updated": "2026-01-02T03:00:00+0200",
                    "reporter": {"accountId": "a", "displayName": "Avery"},
                    "comment": {"comments": [], "total": 1},
                }},
            ]})

        self.transport(handler)
        self.assertEqual(sync.sync_tickets_from_external(adapter)["new"], 1)
        self.assertEqual(self.db.query(TicketRecord).one().external_id, "IT-1")
        self.assertTrue(self.db.query(ExternalConversationRecord).one().is_private)
        self.assertEqual(requests[1]["nextPageToken"], "next")
        sync.queue_old_ticket_fetch(adapter, start_at=datetime(2026, 1, 1),
                                    end_at=datetime(2026, 2, 1), requested_by="admin")
        self.assertEqual(sync.sync_tickets_from_external(adapter)["errors"], 0)
        state = self.db.query(SyncStateRecord).one()
        self.assertTrue(state.history_complete)
        self.assertEqual(state.last_synced_at, datetime(2026, 1, 2, 0, 59, 55))
        self.assertIn('updated < "2026-02-01 00:00"', requests[-1]["jql"])

    def test_confluence_draft_versions_and_cursor(self):
        version = 1

        def handler(request):
            self.assertEqual(request.url.host, "team.atlassian.net")
            self.assertEqual(request.url.path, "/wiki/api/v2/spaces/51/pages")
            self.assertEqual(request.method, "GET")
            if request.url.params.get("cursor") == "next":
                return httpx.Response(200, json={"results": []})
            return httpx.Response(200, json={
                "_links": {"next": "https://attacker.org/?cursor=next"},
                "results": [{
                    "title": "Runbook", "id": "42", "spaceId": "51", "status": "current",
                    "version": {"number": version},
                    "body": {"storage": {"value": "<p>Help &amp; support</p><script>hidden</script>"}},
                }],
            })

        self.transport(handler)
        self.assertEqual(asyncio.run(import_pages(self.db, "admin"))["created"], 1)
        article = self.db.query(KbArticleRecord).one()
        self.assertEqual(article.status, "draft")
        self.assertIn("Help & support", article.content)
        self.assertNotIn("hidden", article.content)
        self.assertEqual(asyncio.run(import_pages(self.db, "admin"))["unchanged"], 1)
        version += 1
        self.assertEqual(asyncio.run(import_pages(self.db, "admin"))["created"], 1)
        self.assertEqual(self.db.query(KbArticleRecord).count(), 2)

    def test_scope_and_token_protection(self):
        from app.backend import settings

        original = registry.provider_scope("jira")
        with patch.dict(os.environ, {"JIRA_PROJECT_KEY": "OPS"}):
            self.assertNotEqual(original, registry.provider_scope("jira"))
        for prefix in ("JIRA", "CONFLUENCE"):
            self.assertEqual(settings.get_settings()[f"{prefix}_API_TOKEN"], "****")
            with self.assertRaisesRegex(ValueError, "requires re-entering"):
                settings.update_settings({
                    f"{prefix}_BASE_URL": "https://other.atlassian.net",
                    f"{prefix}_API_TOKEN": "****",
                }, actor_id="admin")

    def test_attachment_origin_and_limit(self):
        adapter = registry.get_adapter()

        def handler(request):
            self.assertEqual(request.url.host, "team.atlassian.net")
            self.assertEqual(request.url.params["redirect"], "false")
            return httpx.Response(200, content=b"data")

        self.transport(handler)
        url = "https://team.atlassian.net/rest/api/3/attachment/content/23"
        self.assertEqual(asyncio.run(adapter.download_attachment(url, 4)), b"data")
        with self.assertRaises(ValueError):
            asyncio.run(adapter.download_attachment(url, 3))
        with self.assertRaises(ValueError):
            asyncio.run(adapter.download_attachment(url.replace("team", "other"), 4))

    def test_confluence_worker_lifecycle(self):
        from app.backend import main, sync_worker
        from app.backend.schema import KbArticleUpdate
        from app.backend.database import UserRecord
        from fastapi import HTTPException

        version = 1
        status = "current"
        body_reads = []

        def handler(request):
            page = {"title": "Recovery", "id": "42", "spaceId": "51",
                    "status": status, "version": {"number": version}}
            if request.url.path.endswith("/spaces/51/pages"):
                self.assertNotIn("body-format", request.url.params)
                if status == "missing":
                    return httpx.Response(200, json={"results": []})
                return httpx.Response(200, json={"results": [page]})
            self.assertEqual(request.url.path, "/wiki/api/v2/pages/42")
            body_reads.append(version)
            return httpx.Response(200, json={
                **page, "body": {"storage": {"value": f"<p>Revision {version}</p>"}},
            })

        self.transport(handler)
        self.enterContext(patch.object(sync_worker, "SessionLocal", self.sessions))
        self.enterContext(patch.object(sync_worker, "_refresh_admin_settings"))
        self.enterContext(patch.dict(os.environ, {"CONFLUENCE_SYNC_ENABLED": "true"}))
        with patch.dict(os.environ, {"CONFLUENCE_SYNC_ENABLED": "false"}):
            sync_worker._confluence_sync_job()
        self.assertEqual(body_reads, [])
        sync_worker._confluence_sync_job()
        sync_worker._confluence_sync_job()
        self.assertEqual(body_reads, [1])
        first = self.db.query(KbArticleRecord).one()
        self.assertEqual(first.status, "draft")
        first.status = "published"
        first.reviewer_id = "reviewer"
        first.published_at = datetime.now()
        self.db.commit()
        version = 2
        with patch("app.backend.ticket_vectors.remove_kb_documents") as remove:
            sync_worker._confluence_sync_job()
            self.db.expire_all()
            remove.assert_called_once()
            self.assertEqual(remove.call_args.args[1], [first.id])
        self.assertEqual(first.status, "archived")
        self.assertIsNone(first.reviewer_id)
        self.assertIsNone(first.published_at)
        self.assertEqual(first.confluence_state, "superseded")
        with self.assertRaises(HTTPException) as raised:
            asyncio.run(main.update_kb_article(first.id, KbArticleUpdate(status="draft"),
                                               self.db, UserRecord(id="admin", name="Admin")))
        self.assertEqual(raised.exception.status_code, 409)
        second = self.db.query(KbArticleRecord).filter_by(status="draft").one()
        self.assertIn("Revision 2", second.content)
        for status in ("archived", "trashed", "deleted", "missing"):
            with self.subTest(status=status):
                counts = asyncio.run(import_pages(self.db))
                self.assertEqual(counts["archived"], 1)
                self.assertEqual(second.status, "archived")
                self.assertEqual(asyncio.run(import_pages(self.db))["archived"], 0)
                status = "current"
                self.assertEqual(asyncio.run(import_pages(self.db))["restored"], 1)
                self.assertEqual(second.status, "draft")
                self.assertEqual(first.status, "archived")
        self.assertEqual(body_reads, [1, 2])
        self.assertEqual(self.db.query(KbArticleRecord).count(), 2)

    def test_confluence_failed_inventory_and_scope_change_preserve_publication(self):
        original = KbArticleRecord(
            id="kb-confluence-original", slug="original", title="Original", status="published",
            confluence_scope="team.atlassian.net/51", confluence_page_id="42",
            confluence_state="current", confluence_version=1,
        )
        self.db.add(original)
        self.db.commit()

        def handler(request):
            if request.url.path.endswith("/52/pages"):
                return httpx.Response(200, json={"results": []})
            if "cursor" in request.url.params:
                return httpx.Response(429)
            return httpx.Response(200, json={"results": [], "_links": {"next": "?cursor=2"}})

        self.transport(handler)
        with self.assertRaises(httpx.HTTPStatusError):
            asyncio.run(import_pages(self.db))
        with patch.dict(os.environ, {"CONFLUENCE_SPACE_ID": "52"}):
            self.assertEqual(asyncio.run(import_pages(self.db))["archived"], 0)
        self.db.expire_all()
        self.assertEqual(original.status, "published")

    def test_confluence_schedule_history_and_retry(self):
        from app.backend import sync_worker

        scheduler = MagicMock()
        future = datetime.now(timezone.utc) + timedelta(minutes=15)
        scheduler.get_job.return_value.next_run_time = future
        code = 200
        version = 1

        def handler(request):
            if code != 200:
                return httpx.Response(code, text="secret response body")
            return httpx.Response(200, json={"results": [{
                "id": "10", "spaceId": "51", "status": "current", "title": "Guide",
                "version": {"number": version}, "body": {"storage": {"value": "Instructions"}},
            }]})

        self.transport(handler)
        with (
            patch.object(sync_worker, "SessionLocal", self.sessions),
            patch.object(sync_worker, "_refresh_admin_settings"),
            patch.dict(os.environ, {"CONFLUENCE_SYNC_ENABLED": "true"}),
        ):
            sync_worker._confluence_sync_job(scheduler)
        initial = sync_status(self.db)
        self.assertEqual(initial["next_run_at"], future.isoformat())
        self.assertEqual(initial["history"][0]["trigger"], "scheduled")
        self.assertIsNotNone(initial["last_success_at"])
        self.assertEqual(initial["history"][0]["counts"]["scanned"], 1)
        code = 403
        with self.assertRaises(httpx.HTTPStatusError):
            asyncio.run(import_pages(self.db, "admin"))
        failed = sync_status(self.db)
        latest = failed["history"][0]
        self.assertEqual(latest["status"], "failed")
        self.assertIn("403", latest["error"])
        self.assertNotIn("secret response body", json.dumps(failed))
        self.assertEqual(failed["last_success_at"], initial["last_success_at"])
        self.assertEqual(failed["next_run_at"], initial["next_run_at"])
        code = 200
        version = 2
        counts = asyncio.run(import_pages(self.db, "admin", retry_of=latest["id"]))
        self.assertEqual(counts["updated"], 1)
        self.assertEqual(counts["archived"], 1)
        retried = sync_status(self.db)["history"][0]
        self.assertEqual(retried["trigger"], "retry")
        self.assertEqual(retried["retry_of"], latest["id"])
        self.assertEqual(retried["status"], "success")
        with self.assertRaises(SyncConflict):
            asyncio.run(import_pages(self.db, "admin", retry_of=latest["id"]))
        with patch.dict(os.environ, {"CONFLUENCE_SPACE_ID": "52"}):
            self.assertEqual(sync_status(self.db)["history"], [])
        with patch.dict(os.environ, {"CONFLUENCE_SYNC_ENABLED": "false"}):
            self.assertIsNone(sync_status(self.db)["next_run_at"])

    def test_confluence_rate_limit_and_partial_retry(self):
        responses = [
            httpx.Response(200, json={"results": [{
                "id": "19", "spaceId": "51", "status": "current", "title": "Empty",
                "version": {"number": 1}, "body": {"storage": {"value": ""}},
            }]}),
            httpx.Response(429, headers={"Retry-After": "120"}),
        ]
        self.transport(lambda request: responses.pop(0))
        asyncio.run(import_pages(self.db, "admin"))
        latest = sync_status(self.db)["history"][0]
        self.assertEqual(latest["status"], "partial")
        self.assertEqual(latest["counts"]["invalid"], 1)
        with self.assertRaises(httpx.HTTPStatusError):
            asyncio.run(import_pages(self.db, "admin", retry_of=latest["id"]))
        limited = sync_status(self.db)["history"][0]
        self.assertIsNotNone(limited["retry_after"])
        with self.assertRaises(SyncConflict):
            asyncio.run(import_pages(self.db, "admin", retry_of=limited["id"]))
        self.assertEqual(len(sync_status(self.db)["history"]), 2)

    def test_confluence_crash_recovery_and_history_limit(self):
        from app.backend.database import ConfluenceSyncRun

        scope = "team.atlassian.net/51"
        run = ConfluenceSyncRun(scope=scope, active_scope=scope, trigger="manual",
                                started_at=datetime.utcnow(), status="running")
        self.db.add(run)
        self.db.commit()
        with self.assertRaises(SyncConflict):
            asyncio.run(import_pages(self.db, "admin"))
        run.started_at -= timedelta(hours=3)
        self.db.commit()
        self.assertEqual(sync_status(self.db)["history"][0]["status"], "failed")
        self.transport(lambda request: httpx.Response(200, json={"results": []}))
        asyncio.run(import_pages(self.db, "admin", retry_of=run.id))
        self.assertEqual(run.status, "failed")
        for _ in range(20):
            asyncio.run(import_pages(self.db, "admin"))
        status = sync_status(self.db)
        self.assertEqual(len(status["history"]), 20)
        self.assertGreater(status["history"][0]["id"], status["history"][-1]["id"])

    def test_jira_scheduler_failure_and_manual_retry(self):
        from app.backend import main, sync_worker

        scheduler = MagicMock()
        future = datetime.now(timezone.utc) + timedelta(minutes=1)
        scheduler.get_job.return_value.next_run_time = future
        responses = [
            httpx.Response(200, json={"issues": [], "isLast": True}),
            httpx.Response(403, text="private Jira response"),
            httpx.Response(200, json={"issues": [], "isLast": True}),
        ]
        self.transport(lambda request: responses.pop(0))
        with (
            patch.object(sync_worker, "SessionLocal", self.sessions),
            patch.object(sync_worker, "_refresh_admin_settings"),
        ):
            sync_worker._sync_job(scheduler)
        scheduler.get_job.assert_called_with("sync_job")
        initial = main.jira_sync_status(self.db)
        self.assertEqual(initial["scope"], "team.atlassian.net/IT")
        self.assertEqual(initial["history"][0]["trigger"], "scheduled")
        self.assertEqual(initial["next_run_at"], future.isoformat())
        self.assertIsNotNone(initial["last_success_at"])
        adapter = registry.get_adapter()
        binding_id = registry.provider_scope("jira")
        sync.sync_tickets_from_external(adapter, binding_id=binding_id)
        failed = main.jira_sync_status(self.db)
        self.assertEqual(failed["last_success_at"], initial["last_success_at"])
        latest = failed["history"][0]
        self.assertEqual(latest["status"], "failed")
        self.assertIn("HTTP 403", latest["error"])
        self.assertNotIn("private Jira response", json.dumps(failed))
        self.assertEqual(latest["counts"]["errors"], 1)
        with patch.dict(os.environ, {"JIRA_PROJECT_KEY": "OPS"}):
            self.assertEqual(main.jira_sync_status(self.db)["history"], [])
            with self.assertRaises(SyncConflict):
                sync.sync_tickets_from_external(registry.get_adapter(), retry_of=latest["id"])
        sync.sync_tickets_from_external(adapter, binding_id=binding_id, retry_of=latest["id"])
        final = main.jira_sync_status(self.db)
        self.assertEqual(final["next_run_at"], future.isoformat())
        self.assertEqual(final["history"][0]["retry_of"], latest["id"])
        self.assertEqual(final["history"][0]["trigger"], "retry")
        self.assertEqual(final["history"][0]["status"], "success")
        with self.assertRaises(SyncConflict):
            sync.sync_tickets_from_external(adapter, binding_id=binding_id, retry_of=latest["id"])

    def test_jira_range_partial_retry_and_cooldown(self):
        from app.backend import main

        adapter = registry.get_adapter()
        calls = []
        responses = [
            httpx.Response(200, json={"issues": [
                {"key": "IT-1", "fields": {"summary": "Printer"}},
                {"key": "IT-2", "fields": {"summary": "x" * 501}},
            ]}),
            httpx.Response(429, headers={"Retry-After": "120"}),
        ]

        def handler(request):
            calls.append(json.loads(request.content)["jql"])
            return responses.pop(0)

        self.transport(handler)
        sync.queue_old_ticket_fetch(adapter, start_at=datetime(2026, 1, 1),
                                    end_at=datetime(2026, 2, 1), requested_by="admin")
        sync.sync_tickets_from_external(adapter)
        partial = main.jira_sync_status(self.db)["history"][0]
        self.assertEqual(partial["status"], "partial")
        self.assertEqual(partial["counts"]["scanned"], 2)
        self.assertEqual(partial["counts"]["new"], 1)
        self.assertEqual(partial["counts"]["invalid"], 1)
        self.assertEqual(partial["counts"]["historical"], 1)
        sync.sync_tickets_from_external(adapter, retry_of=partial["id"])
        self.assertEqual(calls[0], calls[1])
        self.assertIn('updated < "2026-02-01 00:00"', calls[1])
        limited = main.jira_sync_status(self.db)["history"][0]
        self.assertIsNotNone(limited["retry_after"])
        with self.assertRaises(SyncConflict):
            sync.sync_tickets_from_external(adapter, retry_of=limited["id"])
        self.assertEqual(len(calls), 2)
        self.assertFalse(self.db.query(SyncStateRecord).one().history_complete)

    def test_read_only_connection_checks_for_both_products(self):
        from app.backend.integrations.atlassian_connection import check_connection, connection_from_form

        requests = []
        responses = {
            "/rest/api/3/myself": {"accountId": "jira-account"},
            "/rest/api/3/project/IT": {"key": "IT"},
            "/rest/api/3/search/jql": {"issues": []},
            "/wiki/rest/api/user/current": {"accountId": "wiki-account"},
            "/wiki/api/v2/spaces/51": {"id": "51", "status": "current"},
            "/wiki/api/v2/spaces/51/pages": {"results": []},
        }

        def handler(request):
            self.assertEqual(request.method, "GET")
            self.assertEqual(request.url.host, "team.atlassian.net")
            self.assertIn("authorization", request.headers)
            requests.append(request.url.path)
            return httpx.Response(200, json=responses[request.url.path])

        self.transport(handler)
        for product, target in [("jira", "it"), ("confluence", "51")]:
            connection = connection_from_form(product, {
                "site": "https://team.atlassian.net", "email": "reader@example.org",
                "target": target, "token": "****",
            })
            self.assertEqual(connection.token, "test")
            result = asyncio.run(check_connection(connection))
            self.assertEqual(result, {"target": target.upper(), "site": "team.atlassian.net"})
        self.assertEqual(requests, list(responses))
        self.assertEqual(self.db.query(TicketRecord).count(), 0)
        self.assertEqual(self.db.query(KbArticleRecord).count(), 0)

    def test_connection_input_and_saved_token_boundaries(self):
        from app.backend.integrations.atlassian_connection import connection_from_form

        for product, target in [("jira", "IT"), ("confluence", "51")]:
            form = {"site": "team.atlassian.net", "email": "reader@example.org", "target": target}
            for invalid in (
                {"email": "invalid"}, {"email": "changed@example.org"}, {"site": "other.atlassian.net"},
                {"site": "http://team.atlassian.net"}, {"site": "team.atlassian.net@attacker.org"},
                {"target": "../users"}, {"target": ""}, {"token": "your-key-here"},
                {"token": "broken****"}, {"token": "secret\r\nheader"},
            ):
                with self.subTest(product=product, invalid=invalid), self.assertRaises(ValueError):
                    connection_from_form(product, {**form, **invalid})
            with patch.dict(os.environ, {f"{product.upper()}_API_TOKEN": ""}):
                with self.assertRaisesRegex(ValueError, "API token"):
                    connection_from_form(product, form)
            entered = connection_from_form(product, {
                **form, "site": "other.atlassian.net", "token": "unsaved-token",
            })
            self.assertEqual(entered.host, "other.atlassian.net")
            self.assertEqual(entered.token, "unsaved-token")
            self.assertNotIn("unsaved-token", repr(entered))
            self.assertEqual(os.environ[f"{product.upper()}_API_TOKEN"], "test")

    def test_connection_failures_are_actionable_and_secret_free(self):
        from app.backend.integrations.atlassian_connection import (
            check_connection, connection_from_form, ConnectionFailure,
        )

        queue = []

        def handler(request):
            response = queue.pop(0)
            if isinstance(response, Exception):
                raise response
            return response

        self.transport(handler)
        for product, target in [("jira", "IT"), ("confluence", "51")]:
            connection = connection_from_form(product, {
                "site": "team.atlassian.net", "email": "reader@example.org", "target": target,
            })
            for stage, failure, message in [
                (0, httpx.Response(401, text="sensitive"), "credentials"),
                (0, httpx.Response(200, json={"type": "anonymous"}), "active account"),
                (0, httpx.Response(200, json={"accountId": "a", "active": False}), "active account"),
                (0, httpx.Response(200, json={"accountId": "a", "emailAddress": "other@example.org"}), "active account"),
                (0, httpx.Response(200, text="sensitive"), "unexpected response"),
                (0, httpx.Response(302, headers={"Location": "https://sensitive.example/"}), "redirected"),
                (0, httpx.ConnectError("sensitive"), "Could not reach"),
                (0, httpx.ReadTimeout("sensitive"), "timed out"),
                (1, httpx.Response(403, text="sensitive"), "permissions"),
                (1, httpx.Response(404, text="sensitive"), "Cannot find"),
                (1, httpx.Response(200, json={"id": "9", "key": "OTHER"}), "different identifier"),
                (1, httpx.Response(200, json={"id": "51", "key": "IT", "status": "archived"}), "archived"),
                (2, httpx.Response(429, text="sensitive"), "rate limiting"),
                (2, httpx.Response(503, text="sensitive"), "HTTP 503"),
                (2, httpx.Response(403, text="sensitive"), "issues in project" if product == "jira" else "pages in space"),
            ]:
                with self.subTest(product=product, stage=stage, message=message):
                    queue[:] = [
                        httpx.Response(200, json={"accountId": "a"}),
                        httpx.Response(200, json={"key": "IT", "id": "51"}),
                    ][:stage] + [failure]
                    with self.assertRaisesRegex(ConnectionFailure, message) as raised:
                        asyncio.run(check_connection(connection))
                    self.assertNotIn("sensitive", str(raised.exception))
                    self.assertEqual(queue, [])
