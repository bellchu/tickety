import hashlib
import os
import re
from html.parser import HTMLParser
from urllib.parse import parse_qs, urlsplit

import httpx
from pydantic import ValidationError
from sqlalchemy import select, text
from sqlalchemy.orm import Session

from ..database import KbArticleRecord
from ..schema import KbArticleCreate
from .atlassian import cloud_host


class StorageText(HTMLParser):
    def __init__(self):
        super().__init__()
        self.parts: list[str] = []
        self.hidden = 0

    def handle_starttag(self, tag, attrs):
        if tag in {"script", "style", "ac:parameter"}:
            self.hidden += 1
        if tag in {"br", "li", "p", "tr", "div", "pre"}:
            self.parts.append("\n")

    def handle_endtag(self, tag):
        if tag in {"script", "style", "ac:parameter"}:
            self.hidden = max(0, self.hidden - 1)
        if tag in {"p", "li", "div", "tr", "pre", "h1", "h2", "h3", "h4", "h5", "h6"}:
            self.parts.append("\n")
        if tag in {"td", "th"}:
            self.parts.append("\t")

    def handle_data(self, data):
        if not self.hidden:
            self.parts.append(data)

    def unknown_decl(self, data):
        if data.startswith("CDATA["):
            self.handle_data(data[6:])


def configured() -> bool:
    return all(os.getenv(f"CONFLUENCE_{key}", "").strip() for key in (
        "BASE_URL", "SPACE_ID", "EMAIL", "API_TOKEN",
    ))


async def inventory(client: httpx.AsyncClient, endpoint: str, space: str) -> dict[str, dict]:
    params = {"limit": "100", "status": "current"}
    seen = set()
    pages = {}
    while True:
        response = await client.get(f"{endpoint}/spaces/{space}/pages", params=params)
        response.raise_for_status()
        data = response.json()
        if not isinstance(data, dict) or not isinstance(data.get("results"), list):
            raise RuntimeError("Invalid Confluence page listing")
        for page in data["results"]:
            if not isinstance(page, dict) or str(page.get("spaceId")) != space:
                raise RuntimeError("Invalid Confluence page scope")
            page_id = str(page.get("id", ""))
            if not re.fullmatch(r"[1-9][0-9]*", page_id) or page_id in pages:
                raise RuntimeError("Invalid or duplicate Confluence page ID")
            if page.get("status") == "current":
                version = page.get("version")
                if not isinstance(version, dict) or not isinstance(version.get("number"), int) or version["number"] < 1:
                    raise RuntimeError("Missing Confluence page version")
            elif page.get("status") not in {"archived", "trashed", "deleted"}:
                raise RuntimeError("Unexpected Confluence page status")
            pages[page_id] = page
        link = (data.get("_links") or {}).get("next") or response.links.get("next", {}).get("url")
        if not link:
            if (data.get("meta") or {}).get("hasMore") or data.get("hasMore"):
                raise RuntimeError("Incomplete Confluence listing")
            return pages
        cursor = parse_qs(urlsplit(link).query).get("cursor", [None])[0]
        if not cursor or cursor in seen:
            raise RuntimeError("Invalid Confluence cursor")
        seen.add(cursor)
        params["cursor"] = cursor


def _draft(page: dict, source: str, version: int) -> KbArticleCreate | None:
    parser = StorageText()
    parser.feed(page["body"]["storage"]["value"])
    parser.close()
    body = "".join(parser.parts).strip()
    if not body:
        return None
    try:
        return KbArticleCreate(
            title=page.get("title"),
            content=f"{body}\n\nSource: {source} (version {version})",
            category="Confluence",
            tags=f"confluence,space-{page['spaceId']}",
        )
    except ValidationError:
        return None


def configured_scope() -> str:
    host = cloud_host(os.getenv("CONFLUENCE_BASE_URL", ""))
    space = os.getenv("CONFLUENCE_SPACE_ID", "").strip()
    if not re.fullmatch(r"[1-9][0-9]*", space) or not configured():
        raise ValueError("Configure Confluence email, API token and numeric space ID")
    return f"{host}/{space}"


async def reconcile_pages(db: Session, scope: str, author_id: str | None) -> dict[str, int]:
    from ..ticket_vectors import remove_kb_documents

    host, space = scope.split("/")
    endpoint = f"https://{host}/wiki/api/v2"
    auth = (os.environ["CONFLUENCE_EMAIL"].strip(), os.environ["CONFLUENCE_API_TOKEN"].strip())
    counts = {"created": 0, "unchanged": 0, "invalid": 0, "archived": 0, "restored": 0}
    rows = select(
        KbArticleRecord.id, KbArticleRecord.confluence_page_id,
        KbArticleRecord.confluence_version, KbArticleRecord.confluence_state,
    ).filter(
        KbArticleRecord.confluence_scope == scope,
        KbArticleRecord.confluence_state != "superseded",
    )
    with Session(db.get_bind()) as reader:
        snapshot = {row.id: tuple(row) for row in reader.execute(rows)}
    revisions = {(page_id, version): key for key, page_id, version, _ in snapshot.values()}
    known_pages = {page_id for page_id, _ in revisions}
    changes = {}
    drafts = []
    async with httpx.AsyncClient(auth=auth, timeout=30) as client:
        pages = await inventory(client, endpoint, space)
        counts.update(scanned=len(pages), updated=0)
        for article_id, page_id, version, state in snapshot.values():
            page = pages.get(page_id)
            if not page or page["status"] != "current":
                target = page["status"] if page else "unavailable"
            elif version > page["version"]["number"]:
                raise RuntimeError("Confluence returned an older version")
            elif version < page["version"]["number"]:
                target = "superseded"
            else:
                target = "current"
            if state != target:
                changes[article_id] = target

        for page_id, page in pages.items():
            if page["status"] != "current":
                continue
            version = page["version"]["number"]
            existing = revisions.get((page_id, version))
            if existing:
                if existing not in changes:
                    counts["unchanged"] += 1
                continue
            if "body" not in page or not (page.get("body") or {}).get("storage"):
                response = await client.get(f"{endpoint}/pages/{page_id}", params={"body-format": "storage"})
                response.raise_for_status()
                page = response.json()
                if (
                    str(page["id"]) != page_id or str(page["spaceId"]) != space
                    or page["status"] != "current" or page["version"]["number"] != version
                ):
                    raise RuntimeError("Confluence page changed during sync")
            source = f"https://{host}/wiki/pages/viewpage.action?pageId={page_id}"
            identity = hashlib.sha256(f"{scope}:{page_id}:{version}".encode()).hexdigest()
            article_id = f"kb-confluence-{identity}"
            draft = _draft(page, source, version)
            if not draft:
                counts["invalid"] += 1
                continue
            if page_id in known_pages:
                counts["updated"] += 1
            drafts.append(KbArticleRecord(
                id=article_id, slug=article_id, author_id=author_id, confluence_scope=scope,
                confluence_page_id=page_id, confluence_version=version, confluence_state="current",
                **draft.model_dump(),
            ))

    if not changes and not drafts:
        return counts
    if db.get_bind().dialect.name == "postgresql":
        db.execute(text("SELECT pg_advisory_xact_lock(hashtext(:scope))"), {"scope": f"confluence:{scope}"})
    if {row.id: tuple(row) for row in db.execute(rows.with_for_update())} != snapshot:
        raise RuntimeError("Concurrent Confluence sync changed the page inventory")
    for target in sorted(set(changes.values())):
        ids = [key for key, state in changes.items() if state == target]
        restoring = target == "current"
        for offset in range(0, len(ids), 500):
            batch = ids[offset:offset + 500]
            db.query(KbArticleRecord).filter(KbArticleRecord.id.in_(batch)).update({
                KbArticleRecord.confluence_state: target,
                KbArticleRecord.status: "draft" if restoring else "archived",
                KbArticleRecord.reviewer_id: None,
                KbArticleRecord.published_at: None,
                KbArticleRecord.version: KbArticleRecord.version + 1,
            }, synchronize_session=False)
            remove_kb_documents(db, batch)
        counts["restored" if restoring else "archived"] += len(ids)
    db.add_all(drafts)
    counts["created"] = len(drafts)
    return counts
