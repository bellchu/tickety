# Go ticket risk worker

This branch ports Tickety's escalation-risk calculation and bounded backfill
selection to Go. It has no network or database client. Go 1.22 or later and
the standard library are sufficient.

```sh
cd go-worker
go run . < example.json
go vet ./...
go test -race -cover ./...
```

The example emits a score of 68 for INC-42 and skips the terminal ticket.
Input is one JSON document up to 8 MiB. Supply an RFC 3339 `as_of`, optional
additional `terminal_statuses` and a `tickets` array. Each backfill row needs a
unique `id`, `updated_at` and `has_ai_reasoning` (true for any non-null value).
The worker skips completed rows using `escalation_risk_backfilled_at`, sorts
by update time and ID, and returns proposed updates. The default page size
is 25. Set `limit` to select between 1 and 100. No updates are persisted.

## Operations Overview

The authenticated Python endpoint selects eligible active tickets and calls
`tickety-risk score` once per overview request when `TICKETY_GO_RISK=1`.
This mode scores every selected ticket regardless of previous backfill or
triage. Input includes only identifiers, status and scoring fields. The API
validates every returned score, uses it for ranking and reports
`risk_engine: "go"` on success. Worker errors return HTTP 503.

Run the cross-language checks from the repository root with the Python
development environment activated and Go on PATH.

```sh
APP_MODE=demo DATABASE_URL=sqlite:// PYTHONPATH=.:tests \
  python -m unittest discover -s go-worker -p test_parity.py -v
```

For an isolated ARM64 installation, build the binary in the repository root
with `(cd go-worker && CGO_ENABLED=0 GOOS=linux GOARCH=arm64 go build -trimpath -o ../tickety-risk .)`.
Use the repository root as the context for
[the Go backend image](../deploy/go-worker/Containerfile), passing a matching
immutable Python backend image as `BACKEND_IMAGE`, plus `BUILD_SHA` and
`BUILD_TIME`. Remove the staged binary after building. Use the existing
Helm chart in a fresh namespace with [the isolated values](../deploy/go-worker/values.yaml),
separate image tags, ingress host and HTTPS origin settings. The chart
creates separate PostgreSQL storage. Scheduled workers and public backend
HTTPS egress are disabled in this profile. The Python API, migrations,
authentication and Next.js frontend remain required.
