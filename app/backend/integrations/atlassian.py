import re
from urllib.parse import urlsplit


def cloud_host(value: str) -> str:
    value = value.strip().lower()
    url = urlsplit(value if "://" in value else f"https://{value}")
    if (
        url.scheme != "https"
        or not re.fullmatch(r"[a-z0-9][a-z0-9-]*\.atlassian\.net", url.netloc)
        or url.path.rstrip("/") not in {"", "/wiki"}
        or url.query or url.fragment
        or url.netloc == "your-site.atlassian.net"
    ):
        raise ValueError("Enter an HTTPS Atlassian Cloud site ending in .atlassian.net")
    return url.netloc
