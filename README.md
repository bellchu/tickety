<p align="center">
  <img src="app/frontend-next/public/brand/tickety-mark.svg" alt="Tickety OPS Tower mark" width="88">
</p>

<h1 align="center">Tickety OPS Tower</h1>

<p align="center">Self-hosted intelligence for IT service operations.</p>

Tickety brings ticket queues, SLA monitoring, reports, knowledge, business
requirements, and optional AI analysis into one workspace. It reads tickets from Freshservice or Jira Cloud
and imports Confluence Cloud pages for review. Source systems remain read-only.

Built with FastAPI, Next.js, and PostgreSQL. Runs with Docker Compose or
Kubernetes/Helm.

## Go version

**We plan to make the Go version Tickety’s main version.** Development is
underway on the [go-version branch](https://github.com/bellchu/tickety/tree/go-version).

The [Go worker](go-worker/README.md) currently scores escalation risk in
batches for the authenticated Operations Overview and can process offline
backfill snapshots. The Python API still handles access control and database
queries. Standard deployments currently use Python for scoring.

## Atlassian Cloud

Open **Settings → Integrations** as an administrator. Use an account with read
access only to information appropriate for Tickety users. Tickety does not
replicate Atlassian access control lists. Use a site URL such as
`https://team.atlassian.net` and an account email and API token for each product.
Use **Test Connection** before saving. Tickety verifies the account, looks up
the Jira project or Confluence space, and requests a one-item listing of issues
or pages. Empty listings are valid. The check does not save settings, import
records or start a sync. A stored token is used only for its original product,
site and account email. Enter a new token when testing a different site or account.

If credentials are rejected, check the account email and API token. For denied
access, check product access, token scopes and read permissions on the target.
A missing project or space may also be hidden by permissions. Successful checks
cover listing access. They do not test every restricted page, attachment or
directory permission.

### Jira

Select **Jira Cloud**, enter the project key, and save. For deployment settings,
set `ITSM_PROVIDER=jira`, `JIRA_BASE_URL`, `JIRA_PROJECT_KEY`, `JIRA_EMAIL`,
and `JIRA_API_TOKEN` on both the backend and worker. Set the integration account
time zone to UTC for date filtering. Freshservice remains the production default.

Upgrade through migration `0049` before starting the API and worker. Open
**Settings → Integrations → Jira Cloud** or **Settings → Sync** to run a sync
and see the last successful completion, the worker’s next scheduled run and
the latest 20 attempts for this site and project. Counts cover scanned, new,
updated, unchanged and invalid issues, errors and attachment copies. Date-range
runs are labeled separately. Times use the viewer’s time zone.

**Retry sync** retries the latest failed or partial run. A failed date-range
import keeps its pending range. Manual runs leave the automatic schedule intact.
Overlapping and stale retries are blocked, and a rate limit pauses retries until
the displayed time. Interrupted attempts become eligible for retry after two hours.

The worker reads issues in ascending update
order, including descriptions, reporter, assignee, priority, status, dates,
comments, and attachment metadata. Configure private Azure Blob storage for file
copies. Directory refresh reads assignable users for the selected project.
The site and project identify a separate sync cursor and AI approval scope.
Switching projects retains previously imported records. Scheduled runs fetch
up to 50 pages. Request smaller historical date ranges if a range exceeds
50 pages. Jira uses polling and API tokens. Freshworks embedding, webhooks and
OAuth are specific to Freshservice.

### Confluence

Confluence works with either ticket provider. Set `CONFLUENCE_BASE_URL`,
`CONFLUENCE_SPACE_ID` (numeric), `CONFLUENCE_EMAIL`, and `CONFLUENCE_API_TOKEN`
or save them in Settings. Migration `0048` adds Confluence run history.
Revision `0047` associates previous imports with their source where the original source line,
tags and article ID still match.

Automatic sync runs at worker startup and every 15 minutes by default. Configure
`CONFLUENCE_SYNC_INTERVAL_SECONDS` on the worker (60–86400 seconds) or turn off
`CONFLUENCE_SYNC_ENABLED` in deployment settings or **Settings → Integrations**.
**Sync now** runs the same reconciliation on demand, even when automation is off.

Under **Settings → Integrations → Confluence Cloud**, admins can see the last
successful sync, the next run reported by the worker and the most recent 20
attempts for the saved site and space. Times use the viewer’s local time zone.
A manual run leaves the automatic schedule intact. **Awaiting worker** means no
schedule has been reported yet. **Overdue** means the worker has not reported
the next expected run.

**Retry sync** repeats reconciliation for the latest failed or partial attempt.
A retry reads the current source and records its own history entry. Skipped
pages count as partial and do not advance the last successful time. A rate
limit blocks retries until the indicated time. Overlapping runs are blocked.
After two hours an interrupted run becomes eligible for retry.

Each run lists current page IDs and versions in the configured space. Only new
or changed versions need a body download. The importer extracts plain text,
records the source URL and version, and skips empty or oversized drafts. It does
not copy embedded files or interactive macros. Failed listings leave knowledge
unchanged. The worker logs counts or the failure type and retries on its next run.

- New versions enter **Knowledge → Drafts**. Previous versions are archived and
  removed from search. For automatic drafts, an admin or supervisor first saves
  the draft to claim authorship. Another reviewer can then publish it.
- Archived, deleted, moved or inaccessible pages can all disappear from the
  current listing. Such copies are marked unavailable and archived locally.
  No local history is deleted. A returning page goes back to draft review.
- Sync covers only the configured site and space. Switching spaces leaves the
  prior space untouched. Review access to those copies separately.

## Requirements workspace

Open **Work → Requirements** (`/requirements`) to capture an approved project,
request, or enhancement around a business objective. Evidence, questions,
requirements, and user stories stay connected in one workspace. **Worth your
attention** suggests the next useful action from current blockers and business
priorities; users can revisit any part of the work without following a fixed wizard.

- **Bring business context:** paste material or preview TXT, Markdown, EML, DOCX,
  selectable-text PDF, VTT, and SRT files. Classify sources as documents, emails,
  SOPs, or meeting transcripts. Saved evidence is immutable and traceable.
- **Clarify scope:** capture exact evidence excerpts, outcomes, priorities, and
  observable acceptance criteria. Assign business questions to an answer-owner
  role and distinguish blocking decisions from exploratory questions. Keep
  background material and deferred needs without treating them as current delivery.
- **Review with accountability:** compare selected requirements for possible
  conflicts using optional AI assistance. Humans record decisions and sign off
  a specific revision with their review capacity and rationale. Changes to agreed
  scope withdraw its sign-off and story until reviewed again.
- **Prepare the handoff:** create user stories from signed-off requirements,
  copy their acceptance criteria and provenance, or export a Markdown BRD with
  priorities, evidence, decisions, and outstanding exploration. These actions do
  not create external development tickets or constitute deployment approval.

An active session is required, including in demo mode. Initiatives are accessible
to their creator and active administrators. AI requires a configured, available
provider; manual work remains available without it. Suggestions never sign off
requirements or automatically record business decisions.

Uploads are limited to 400 KB and confirmed source text to 100,000 characters.
Scanned PDFs require OCR or transcription beforehand. Unsaved drafts stay only in
the current tab's memory while navigating: save before refreshing or signing out.
See the [business guide](docs/requirements-gathering.md) and
[runtime boundaries](docs/requirements-runtime.md) for details.

## Quick start

For the maintained `dev` branch on MicroK8s, use the
[Dev deployment guide](docs/dev-deployment.md). The isolated Compose evaluation
path below is a separate deployment option.

Requires Docker and Docker Compose 2.24 or later. Run these commands from the
repository root.

1. Copy the environment template:

   ```bash
   cp .env.example .env
   ```

2. Edit `.env` for isolated local evaluation:

   ```dotenv
   APP_MODE=demo
   LOGIN_REQUIRED=true
   ITSM_PROVIDER=standalone
   FRONTEND_URL=http://localhost:3000
   CORS_ALLOW_ORIGINS=http://localhost:3000
   POSTGRES_PASSWORD=replace-with-a-long-random-password
   DATABASE_URL=postgresql+psycopg2://tickety:replace-with-a-long-random-password@postgres:5432/tickety
   ```

   Use the same password in both database settings. URL-encode reserved
   characters in `DATABASE_URL`. Keep `.env` and credentials out of Git.

3. Start the stack:

   ```bash
   ./deploy.sh docker
   ```

4. Create the first administrator:

   ```bash
   docker compose run --rm backend \
     python -m app.backend.bootstrap_admin \
     --name "Project Owner" \
     --email owner@example.com
   ```

   Enter a password of at least 12 characters at the hidden prompt. This command
   works only while the users table is empty; no accounts or sample data are
   created automatically.

Open [localhost:3000](http://localhost:3000) and sign in. Stop the stack with
`docker compose down`; the database is retained.

## Configuration

See [.env.example](.env.example) for all settings.

- **Production:** The template defaults to `APP_MODE=production`, which requires
  an authenticated session and uses a read-only ticket source. Follow
  the [deployment guide](docs/deployment.md) for HTTPS, origins, secrets, and
  infrastructure setup. Keep demo mode local.
- **AI:** Configure Microsoft Foundry (`FOUNDRY_*`) or an OpenAI-compatible
  endpoint (`CUSTOM_*`), select `DEFAULT_MODEL`, and set
  `LLM_ALLOWED_PROVIDER_HOSTS` for production. Automatic AI workflows and
  embeddings are off by default.
- **SSO:** Use the [SSO guide](docs/sso.md) to configure Entra ID, Okta, or
  another OIDC provider.

## Development

Backend checks require Python 3.11 and dependencies from `requirements.lock`.
Run in an activated virtual environment:

```bash
python -m pip install -r requirements.lock
APP_MODE=demo DATABASE_URL=sqlite:// PYTHONPATH=. \
  python -m unittest discover -s tests -p 'test_*.py' -v
```

Frontend checks require Node.js 24 or later and npm 12.2.3:

```bash
cd app/frontend-next
npm ci
npm test
npm run lint
npm run typecheck
npm run build
npm run verify:production-routes
```

The production-route check runs against the completed build. Test and browser
verification history for the requirements workspace is recorded
[separately](docs/requirements-verification.md); local checks do not establish that
a commit has been deployed to Dev or production.

## Documentation

- [Deployment](docs/deployment.md) — Docker Compose and production Kubernetes
- [Development deployment](docs/dev-deployment.md) — MicroK8s
- [Database migrations](docs/database-migrations.md)
- [Performance regression checks](docs/performance-verification.md) — directory, reports, and PostgreSQL fixtures
- [Requirements gathering](docs/requirements-gathering.md) — business workflow and user guide
- [Requirements runtime](docs/requirements-runtime.md) — access, capacity, extraction, AI, and audit boundaries
- [Requirements verification](docs/requirements-verification.md) — regression scenarios and recorded validation limits
- [Freshworks app](freshworks-app/README.md)
- [RAG operations](docs/rag-v2.md) — indexing, rollout, and rollback

## License

[MIT](LICENSE)
