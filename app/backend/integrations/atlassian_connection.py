import re
from dataclasses import dataclass, field
from typing import Literal

import httpx

from ..email_service import normalize_email_address
from ..settings import atlassian_test_token
from .atlassian import cloud_host


Product = Literal["jira", "confluence"]


@dataclass(frozen=True)
class Connection:
    product: Product
    host: str
    email: str
    target: str
    token: str = field(repr=False)


class ConnectionFailure(Exception):
    def __init__(self, message: str, status: int = 502):
        super().__init__(message)
        self.status = status


def connection_from_form(product: Product, payload: dict) -> Connection:
    if set(payload) - {"site", "email", "target", "token"} or not all(
        isinstance(value, str) for value in payload.values()
    ):
        raise ValueError("Provide the site, email, target and optional API token as text.")
    site = payload.get("site", "").strip()
    if not site:
        raise ValueError("Enter your Atlassian site URL.")
    try:
        host = cloud_host(site)
    except ValueError:
        raise ValueError("Enter a valid Atlassian Cloud site such as https://team.atlassian.net.") from None
    if len(host.split(".")[0]) > 63:
        raise ValueError("Enter a valid Atlassian Cloud site URL.")
    email = normalize_email_address(payload.get("email", ""))
    target = payload.get("target", "").strip()
    if product == "jira":
        target = target.upper()
        if not re.fullmatch(r"[A-Z][A-Z0-9_]{0,254}", target):
            raise ValueError("Enter a Jira project key such as IT, without an issue number.")
    elif not re.fullmatch(r"[1-9][0-9]{0,18}", target):
        raise ValueError("Enter the numeric Confluence space ID, not its name or key.")
    token = atlassian_test_token(product, host, email, payload.get("token", "").strip())
    return Connection(product, host, email, target, token)


async def _read(client: httpx.AsyncClient, path: str, *, product: str, resource: str, params=None) -> dict:
    try:
        response = await client.get(path, params=params)
    except httpx.TimeoutException:
        raise ConnectionFailure(f"{product} timed out. Check connectivity and try again.", 504) from None
    except httpx.RequestError:
        raise ConnectionFailure(f"Could not reach {product}. Check the site URL and network connection.") from None
    code = response.status_code
    if code == 401:
        raise ConnectionFailure(f"{product} rejected the credentials. Check the account email and API token.")
    if code == 403:
        raise ConnectionFailure(f"{product} denied access to {resource}. Check account permissions and token scopes.")
    if code == 404:
        hint = "Jira project key" if product == "Jira" else "numeric Confluence space ID"
        raise ConnectionFailure(f"Cannot find {resource}. Check the site URL and {hint}. Access may be restricted.")
    if code == 429:
        raise ConnectionFailure(f"{product} is rate limiting requests. Wait before testing again.", 429)
    if response.is_redirect:
        raise ConnectionFailure(f"{product} redirected the request. Verify the site URL and account access.")
    if code != 200:
        raise ConnectionFailure(f"{product} returned HTTP {code} while checking {resource}. Try again later.")
    try:
        data = response.json()
    except ValueError:
        data = None
    if not isinstance(data, dict):
        raise ConnectionFailure(f"{product} returned an unexpected response while checking {resource}.")
    return data


async def check_connection(connection: Connection) -> dict[str, str]:
    jira = connection.product == "jira"
    product = "Jira" if jira else "Confluence"
    target = connection.target
    resource = f"project {target}" if jira else f"space {target}"
    async with httpx.AsyncClient(
        base_url=f"https://{connection.host}",
        auth=(connection.email, connection.token),
        headers={"Accept": "application/json"},
        follow_redirects=False,
        timeout=10,
    ) as client:
        account = await _read(
            client, "/rest/api/3/myself" if jira else "/wiki/rest/api/user/current",
            product=product, resource=f"the {product} account",
        )
        if (
            not isinstance(account.get("accountId"), str) or not account["accountId"].strip()
            or account.get("type") == "anonymous" or account.get("active") is False
            or str(account.get("emailAddress") or connection.email).lower() != connection.email
        ):
            raise ConnectionFailure(f"{product} could not verify an active account. Check the email and API token.")
        record = await _read(
            client, f"/rest/api/3/project/{target}" if jira else f"/wiki/api/v2/spaces/{target}",
            product=product, resource=resource,
        )
        if str(record.get("key" if jira else "id")) != target:
            raise ConnectionFailure(f"{product} returned a different identifier. Check the configured {resource}.")
        if record.get("archived") is True or record.get("status") in ("archived", "trashed", "deleted"):
            raise ConnectionFailure(f"The selected {resource} is archived or deleted. Choose an active one.")
        listing = await _read(
            client, "/rest/api/3/search/jql" if jira else f"/wiki/api/v2/spaces/{target}/pages",
            product=product, resource=f"issues in {resource}" if jira else f"pages in {resource}",
            params={"jql": f'project = "{target}"', "maxResults": 1, "fields": "id"}
            if jira else {"status": "current", "limit": 1},
        )
        if not isinstance(listing.get("issues" if jira else "results"), list):
            raise ConnectionFailure(f"{product} did not return a valid listing for {resource}.")
    return {"site": connection.host, "target": target}
