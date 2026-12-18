import base64
import os
import re
from datetime import datetime, timezone
from typing import List, Optional

import httpx

from ..schema import ExternalAttachment, ExternalConversation, ExternalTicket, WebhookEvent
from .atlassian import cloud_host
from .base import BaseITSMAdapter


JIRA_PRIORITY_TO_TICKETY = {
    "highest": "P1",
    "high": "P2",
    "medium": "P3",
    "low": "P4",
    "lowest": "P4",
}

TICKETY_PRIORITY_TO_JIRA = {
    "P1": "Highest",
    "P2": "High",
    "P3": "Medium",
    "P4": "Low",
}


class JiraAdapter(BaseITSMAdapter):
    provider_name = "jira"

    def __init__(self):
        site = os.getenv("JIRA_BASE_URL", "").strip()
        self.domain = cloud_host(site) if site else ""
        self.base_url = f"https://{self.domain}" if self.domain else ""
        self.email = os.getenv("JIRA_EMAIL", "").strip()
        self.api_token = os.getenv("JIRA_API_TOKEN", "").strip()
        self.project_key = os.getenv("JIRA_PROJECT_KEY", "").strip().upper()
        self.invalid_issues = 0

    @property
    def sync_scope(self) -> str:
        return f"{self.domain}/{self.project_key}"

    def capability_manifest(self):
        return {
            **super().capability_manifest(),
            "agent.read": {"status": "supported"},
            "attachment.read": {"status": "supported"},
            "conversation.read": {"status": "supported"},
            "webhook.ingest": {"status": "unsupported"},
        }

    def _headers(self) -> dict:
        token = base64.b64encode(f"{self.email}:{self.api_token}".encode("utf-8")).decode("ascii")
        return {
            "Accept": "application/json",
            "Content-Type": "application/json",
            "Authorization": f"Basic {token}",
        }

    def assert_configured(self) -> None:
        missing = [
            name for name, value in (
                ("JIRA_BASE_URL", self.base_url),
                ("JIRA_EMAIL", self.email),
                ("JIRA_PROJECT_KEY", self.project_key),
                ("JIRA_API_TOKEN", self.api_token),
            )
            if not value
        ]
        if missing:
            raise RuntimeError(f"Missing Jira configuration: {', '.join(missing)}")

        if not re.fullmatch(r"[A-Z][A-Z0-9_]*", self.project_key):
            raise ValueError("Invalid Jira project key")

    def map_priority(self, external_priority) -> str:
        key = str(external_priority or "").strip().lower()
        return JIRA_PRIORITY_TO_TICKETY.get(key, "P3")

    def to_jira_priority(self, tickety_priority) -> str:
        key = str(tickety_priority or "P3").strip().upper()
        return TICKETY_PRIORITY_TO_JIRA.get(key, "Medium")

    def map_status(self, external_status) -> str:
        status = str(external_status or "Open").strip()
        if status.lower() in {"done", "closed", "resolved"}:
            return "Closed"
        return status or "Open"

    def build_ticket_url(self, external_id: str) -> str:
        return f"{self.base_url}/browse/{external_id}"

    @staticmethod
    def _parse_datetime(value) -> Optional[datetime]:
        if not value:
            return None
        try:
            parsed = datetime.fromisoformat(str(value).replace("Z", "+00:00"))
            return parsed.astimezone(timezone.utc).replace(tzinfo=None) if parsed.tzinfo else parsed
        except Exception:
            return None

    @staticmethod
    def text_to_adf(text: str) -> dict:
        paragraphs = []
        for raw_line in (text or "").splitlines() or [""]:
            if raw_line:
                paragraphs.append({
                    "type": "paragraph",
                    "content": [{"type": "text", "text": raw_line}],
                })
            else:
                paragraphs.append({"type": "paragraph", "content": []})
        return {"type": "doc", "version": 1, "content": paragraphs}

    @staticmethod
    def adf_to_text(value) -> str:
        if isinstance(value, str):
            return value
        out: list[str] = []

        def walk(node):
            if isinstance(node, dict):
                if node.get("type") == "text" and node.get("text"):
                    out.append(node["text"])
                for child in node.get("content") or []:
                    walk(child)
                if node.get("type") in {"paragraph", "heading", "hardBreak", "codeBlock"}:
                    out.append("\n")
            elif isinstance(node, list):
                for child in node:
                    walk(child)

        walk(value)
        return "".join(out).strip()

    def _parse_issue(self, raw: dict) -> ExternalTicket:
        fields = raw.get("fields") or {}
        priority = fields.get("priority") or {}
        status = fields.get("status") or {}
        reporter = fields.get("reporter") or {}
        assignee = fields.get("assignee") or {}
        issuetype = fields.get("issuetype") or {}
        return ExternalTicket(
            external_id=str(raw.get("key") or raw.get("id") or ""),
            attachments=[
                ExternalAttachment(
                    external_id=str(item["id"]),
                    name=item["filename"],
                    content_type=item.get("mimeType"),
                    size=item.get("size"),
                    download_url=f"{self.base_url}/rest/api/3/attachment/content/{item['id']}",
                )
                for item in fields.get("attachment") or []
                if isinstance(item, dict) and str(item.get("id", "")).isdecimal() and item.get("filename")
            ],
            subject=fields.get("summary") or "(no summary)",
            description=self.adf_to_text(fields.get("description")),
            reporter=reporter.get("emailAddress") or reporter.get("displayName") or "",
            requester_id=reporter.get("accountId"),
            requester_name=reporter.get("displayName"),
            requester_email=reporter.get("emailAddress"),
            resolved_at=self._parse_datetime(fields.get("resolutiondate")),
            external_workspace_id=self.project_key,
            external_status_code=status.get("id"),
            external_priority_code=priority.get("id"),
            priority=self.map_priority(priority.get("name")),
            status="Closed" if (status.get("statusCategory") or {}).get("key") == "done" else self.map_status(status.get("name")),
            assignee_id=assignee.get("accountId"),
            updated_at=self._parse_datetime(fields.get("updated")),
            created_at=self._parse_datetime(fields.get("created")),
            due_by=self._parse_datetime(fields.get("duedate")),
            ticket_type=issuetype.get("name"),
            url=self.build_ticket_url(str(raw.get("key") or "")),
        )

    def _parse_issue_batch(self, raw_issues: list) -> List[ExternalTicket]:
        """Validate issues independently so malformed requester content cannot
        abort a whole provider page."""
        parsed: List[ExternalTicket] = []
        for raw in raw_issues:
            try:
                parsed.append(self._parse_issue(raw))
            except Exception as exc:
                print(
                    "[Jira] ticket parse skipped "
                    f"kind={type(exc).__name__}"
                )
        return parsed

    async def fetch_new_tickets(self, since: Optional[datetime] = None) -> List[ExternalTicket]:
        return await self.fetch_tickets_since(since)

    async def fetch_updated_tickets(self, since: datetime) -> List[ExternalTicket]:
        return await self.fetch_tickets_since(since)

    async def fetch_tickets_since(self, since: Optional[datetime], max_pages: Optional[int] = None) -> List[ExternalTicket]:
        return await self.fetch_range(since, None, max_pages)

    async def fetch_range(
        self, since: Optional[datetime], until: Optional[datetime], max_pages: Optional[int] = None
    ) -> list[ExternalTicket]:
        self.assert_configured()
        jql = f'project = "{self.project_key}"'
        if since:
            jql += f' AND updated >= "{since.strftime("%Y-%m-%d %H:%M")}"'
        if until:
            jql += f' AND updated < "{until.strftime("%Y-%m-%d %H:%M")}"'
        jql += " ORDER BY updated ASC, key ASC"
        pages = max(1, max_pages or 50)
        return await self.search_issues(jql, max_results=100 * pages, max_pages=pages, require_complete=until is not None)

    async def search_issues(self, jql: str, max_results: int = 100, max_pages: int = 50, *, require_complete=False) -> List[ExternalTicket]:
        self.assert_configured()
        self.invalid_issues = 0
        out: list[ExternalTicket] = []
        next_page_token = None
        total_cap = max(1, max_results)
        page_cap = max(1, max_pages)
        async with httpx.AsyncClient(timeout=30) as client:
            page = 0
            while len(out) < total_cap and page < page_cap:
                payload = {
                    "jql": jql,
                    "maxResults": min(100, total_cap - len(out)),
                    "fields": [
                        "summary", "description", "priority", "status", "reporter", "assignee",
                        "updated", "created", "duedate", "issuetype", "resolutiondate",
                        "comment", "attachment",
                    ],
                }
                if next_page_token:
                    payload["nextPageToken"] = next_page_token
                resp = await client.post(
                    f"{self.base_url}/rest/api/3/search/jql",
                    headers=self._headers(),
                    json=payload,
                )
                resp.raise_for_status()
                data = resp.json()
                if not isinstance(data, dict):
                    raise RuntimeError("Jira search response must be an object")
                issues = data.get("issues")
                if not isinstance(issues, list):
                    raise RuntimeError("Jira issues must be a list")
                comments = {raw.get("key"): (raw.get("fields") or {}).get("comment")
                            for raw in issues if isinstance(raw, dict) and isinstance(raw.get("fields"), dict)}
                parsed = self._parse_issue_batch(issues)
                self.invalid_issues += len(issues) - len(parsed)
                for ticket in parsed:
                    batch = comments.get(ticket.external_id)
                    if batch is not None:
                        if batch.get("startAt", 0) or batch.get("total") != len(batch["comments"]):
                            ticket.conversations = await self.fetch_ticket_conversations(ticket.external_id)
                        else:
                            ticket.conversations = self._comments(batch["comments"])
                        for comment in ticket.conversations:
                            comment.incoming = bool(ticket.requester_id and comment.author_id == ticket.requester_id)
                        ticket.conversations_loaded = True
                    out.append(ticket)
                next_page_token = data.get("nextPageToken")
                if data.get("isLast") or not next_page_token or not issues:
                    break
                page += 1
            else:
                if require_complete:
                    raise RuntimeError("Jira range exceeds page limit")
        return out

    async def download_attachment(self, download_url: str, max_bytes: int) -> bytes:
        self.assert_configured()
        prefix = f"{self.base_url}/rest/api/3/attachment/content/"
        if not download_url.startswith(prefix) or not re.fullmatch(r"[0-9]+", download_url[len(prefix):]):
            raise ValueError("Invalid Jira attachment URL")
        content = bytearray()
        async with httpx.AsyncClient(timeout=120, follow_redirects=False) as client:
            async with client.stream(
                "GET", download_url, auth=(self.email, self.api_token), params={"redirect": "false"}
            ) as response:
                response.raise_for_status()
                async for chunk in response.aiter_bytes():
                    if len(content) + len(chunk) > max_bytes:
                        raise ValueError("attachment_too_large")
                    content.extend(chunk)
        return bytes(content)

    def _comments(self, rows: list) -> list[ExternalConversation]:
        comments = []
        for row in rows:
            author = row.get("author") or {}
            comments.append(ExternalConversation(
                external_id=str(row["id"]),
                body=self.adf_to_text(row.get("body")),
                author_id=author.get("accountId"),
                author_name=author.get("displayName"),
                author_email=author.get("emailAddress"),
                is_private=bool(row.get("visibility")) or row.get("jsdPublic") is False,
                created_at=self._parse_datetime(row.get("created")),
                updated_at=self._parse_datetime(row.get("updated")),
            ))
        return comments

    async def fetch_ticket_conversations(self, external_id: str, max_pages=None):
        self.assert_configured()
        if not re.fullmatch(r"[A-Z][A-Z0-9_]*-[0-9]+", external_id):
            raise ValueError("Invalid Jira issue key")
        rows = []
        async with httpx.AsyncClient(timeout=30) as client:
            for _ in range(max_pages or 100):
                response = await client.get(
                    f"{self.base_url}/rest/api/3/issue/{external_id}/comment",
                    headers=self._headers(),
                    params={"startAt": len(rows), "maxResults": 100},
                )
                response.raise_for_status()
                data = response.json()
                rows.extend(data["comments"])
                if len(rows) >= data["total"]:
                    return self._comments(rows)
                if not data["comments"]:
                    break
        raise RuntimeError("Incomplete Jira comment listing")

    async def fetch_agents(self, max_pages: Optional[int] = None) -> List[dict]:
        self.assert_configured()
        users = await self._fetch_user_pages(
            "/rest/api/3/user/assignable/search",
            {"project": self.project_key},
            max_pages=max_pages,
        )
        return [self._normalize_agent(u) for u in users]

    async def _fetch_user_pages(
        self,
        path: str,
        params: dict,
        max_pages: Optional[int] = None,
    ) -> List[dict]:
        out: list[dict] = []
        page_size = 100
        page = 0
        cap = max_pages if max_pages is not None else 50
        async with httpx.AsyncClient(timeout=30) as client:
            while page < cap:
                page_params = {
                    **params,
                    "startAt": page * page_size,
                    "maxResults": page_size,
                }
                resp = await client.get(
                    f"{self.base_url}{path}",
                    headers=self._headers(),
                    params=page_params,
                )
                resp.raise_for_status()
                batch = resp.json()
                if not isinstance(batch, list):
                    raise RuntimeError("Invalid Jira agent response")
                out.extend(batch)
                if len(batch) < page_size:
                    break
                page += 1
        return out

    @staticmethod
    def _normalize_agent(raw: dict) -> dict:
        display_name = raw.get("displayName") or raw.get("name") or raw.get("emailAddress") or ""
        return {
            "id": raw.get("accountId") or raw.get("key") or raw.get("name") or "",
            "name": display_name,
            "display_name": display_name,
            "email": raw.get("emailAddress") or "",
            "job_title": raw.get("accountType") or "Jira user",
            "active": raw.get("active") is not False,
        }

    def parse_webhook(
        self,
        payload: dict,
        headers: dict,
        raw_body: bytes | None = None,
    ) -> Optional[WebhookEvent]:
        issue = payload.get("issue") or {}
        key = issue.get("key")
        if not key:
            return None
        return WebhookEvent(
            event_type=payload.get("webhookEvent") or "issue_updated",
            external_id=str(key),
            raw=payload,
        )
