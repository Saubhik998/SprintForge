# SprintForge

**Make work move.** Private task and sprint management for small software teams, implemented from the supplied full-stack blueprint.

React + strict TypeScript + Vite · ASP.NET Core 10 + SignalR · MongoDB · Docker · GitHub Actions

![The real SprintForge board](docs/screenshots/board-desktop.png)

## Run locally

Requirements: .NET SDK **10.0.405**, **Node 24**, npm, and MongoDB on `127.0.0.1:27017`. Native development needs no paid service, cloud account, application API key, Python, or Docker.

On Windows, from the repository root:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/Start-Dev.ps1
```

Open **http://localhost:5173** and create your account. The launcher builds the API, installs missing frontend dependencies, starts both services in the background, and checks readiness. Logs and process IDs are in ignored `artifacts/run/`. Stop with:

```powershell
powershell -ExecutionPolicy Bypass -File scripts/Stop-Dev.ps1
```

This workspace includes an ignored portable Node 24 in `.tools/`; the launcher prefers it and leaves the system installation unchanged. A fresh checkout can use an installed Node 24 or create the portable runtime with `npm install --prefix .tools node@24`.

For separate terminals on any supported OS:

```powershell
# Terminal 1, repository root
dotnet restore --locked-mode
dotnet run --project backend/src/SprintForge.Api --no-launch-profile --urls http://127.0.0.1:5080

# Terminal 2
cd frontend
npm ci
npm run dev
```

Default database: `sprintforge_dev`. Override `Mongo__ConnectionString`, `Mongo__Database`, or `App__AllowedOrigin` through environment variables. `.env.example` documents settings; ASP.NET does not automatically load it. Readiness: http://127.0.0.1:5080/health/ready. Open the app through Vite to keep cookies, CSRF, and WebSockets on one origin.

## Implemented features

- Real registration/login/logout, password hashing, normalized unique emails, expiring hashed sessions, CSRF, and rate limits.
- Private workspaces, switching, owner rename/archive, four server-enforced roles, expiring single-use invites, invite revocation, and member removal.
- Ordered five-column Kanban dragging, keyboard status/order alternatives, search/filters, assignment, priorities, dates, estimates, task archiving, comments, and task activity.
- Planned sprint editing, one active sprint, task assignment, immutable completion snapshots, and unfinished task rollover that preserves board status.
- Actual dashboard counts, sprint history, recorded activity, private assignment/comment inboxes, and read receipts.
- Authorized SignalR invalidation, reconnect/focus refresh, explicit stale-write review, responsive navigation, accessible dialogs, and loading/error/empty states.
- Independently buildable services, lockfiles, unit/API/browser tests, health probes, Docker Compose, CI, and manual image publication configuration.

No demo credentials, seeded application accounts, mocked application APIs, synthetic charts, or inactive upload controls. Screenshots show isolated test accounts and tasks created through the real UI.

## Try collaboration

1. Register, create **Website Launch**, and open **Members → Invite teammate**.
2. Register the recipient’s exact email in a separate browser profile/private window. Open the copied link and explicitly accept.
3. Plan a sprint. Add tasks, choose the sprint in their editors, and assign one to the teammate.
4. Move and comment in the second session; observe live changes in the first. Refresh to check persistence.
5. Start/complete the sprint and inspect Overview. Remove the teammate and check that their access ends.

Invites use private manual delivery and expire in 24 hours. Links appear once; revoke and recreate a lost link. No email is sent.

## Architecture and API

```text
backend/src/
  SprintForge.Api/              HTTP, sessions, middleware, SignalR
  SprintForge.Application/      use cases, typed contracts, ports
  SprintForge.Domain/           aggregate, board and sprint rules
  SprintForge.Infrastructure/   MongoDB mapping, indexes, atomic writes
backend/tests/                 domain and real-MongoDB integration tests
frontend/src/                  React views, shared API/state/realtime/UI
frontend/e2e/                  real two-account browser tests
contracts/                     full OpenAPI YAML/JSON and generator
docs/                          original blueprint, implementation, test record
scripts/                       Windows native start/stop helpers
.github/workflows/             frontend, backend, integration, publication
```

Workspace mutations atomically replace a bounded MongoDB aggregate, filtered by version and current authority. Activity and inbox changes commit with the task change. Aggregate mutations require a quoted `If-Match` except creation and invite acceptance. Stale writes return 409 and are never silently replayed. Standalone MongoDB is sufficient.

Read [implementation and security decisions](docs/09-implementation.md), the [complete API contract](contracts/openapi.yaml), the [architecture diagram](diagrams/01-architecture.svg), and the [verification record](docs/10-verification.md). Regenerate contracts with `node contracts/generate.mjs` after installing frontend development dependencies.

## Verify

```powershell
dotnet restore --locked-mode
dotnet format --verify-no-changes --no-restore
dotnet build --no-restore -c Release
dotnet test --no-build -c Release --logger trx
cd frontend
npm ci
npm run lint
npm run typecheck
npm run test
npm run build
npx playwright install chromium
npm run test:e2e
```

Integration tests use unique real MongoDB test databases. Native E2E starts dedicated API/Vite ports and a unique database; cleanup checks the exact test prefix. The browser journey does not mock or intercept API requests. [Verification details](docs/10-verification.md) describe scenarios and artifact locations.

Observed on 12 December 2026: **18 domain tests, 19 integration tests, 8 frontend tests, and 2 browser tests passed**, with zero skipped tests. Lint, strict type checking, locked restore, release builds, native two-account collaboration, automated board accessibility, and the same browser suite through Docker/nginx passed. The container restart smoke verified persisted session and task data after restarting the API. GitHub-hosted CI and public deployment remain unexecuted.

The separate [30-user load test](docs/12-load-test.md) measured 17,062 HTTP requests with no unexpected errors or missing live updates. With one staggered edit/second and all 30 sessions connected, browser DOM updates had a 171 ms median and 340 ms p95 in three real browser witnesses. The same-version bursts exposed the workspace-wide version limit: each 30-way save burst accepted one edit and rejected 29 with HTTP 409. These are local laptop measurements, not production or WAN guarantees. Reproduce with `node scripts/load-test-30.mjs`, then `node scripts/report-load-test.mjs`.

## Containers and delivery

```powershell
# From repository root
docker compose up --build --wait
# Open http://localhost:8080

# From frontend/, test the containers:
$env:E2E_BASE_URL='http://localhost:8080'
npm run test:e2e
Remove-Item Env:E2E_BASE_URL

# From repository root; preserves the database volume
docker compose down
```

Compose binds the frontend to loopback and keeps MongoDB/API private. Its volume is separate from native MongoDB. The workflows run checks and permit manual SHA-tagged image publication after checks pass. This local implementation has not been pushed to a remote or run on GitHub.

Production examples: `compose.deploy.yaml`, `nginx.deploy.conf`, and `deploy.env.example`. Follow [the deployment guide](docs/08-deployment.md) for HTTPS, an explicitly trusted proxy, authenticated persistent MongoDB, backups, and rollback. No public deployment is included.

## Release boundaries

Run one API replica. Limits include retained history: 200 tasks, 20 comments/task, 30 members, 30 pending invites, 50 sprints, 500 retained activity/inbox records, and a measured 12 MiB BSON ceiling. Archive has no restore UI. Email verification and password recovery are not implemented; keep sharing to a private/closed beta until they are. Attachments, custom workflows, email delivery, AI, billing, and distributed coordination are outside this release.

![Actual sprint and task metrics](docs/screenshots/overview-desktop.png)

[Mobile screenshot](docs/screenshots/board-mobile.png) · [Original product requirements](docs/01-product.md)
