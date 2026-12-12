# Verification record

This record describes checks executed on the implementation on **12 December 2026 (Asia/Calcutta)**. It does not claim coverage percentages, production uptime, or cloud deployment. The application does not create sample accounts; test code creates isolated fixtures through real registration endpoints.

## Native checks

The build environment uses .NET SDK 10.0.405 / ASP.NET Core 10.0.16, portable Node 24.24.0, and a real running local MongoDB service. The system-wide Node installation was left unchanged. A portable Node executable is available in this workspace’s ignored `.tools/node_modules/node/bin/` directory.

From the repository root:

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
npm run test:e2e
```

Use Node 24 when running the commands. Windows’ global `npm.ps1` may choose its adjacent Node executable even after a PATH change. For the portable runtime in this workspace, invoke the installed npm CLI explicitly:

```powershell
& .\.tools\node_modules\node\bin\node.exe 'C:\Program Files\nodejs\node_modules\npm\bin\npm-cli.js' --prefix frontend run test
```

## What is exercised

Domain tests exercise move indexes after removal, cross-column ordering, invalid moves without partial mutation, archiving, role permissions, one active sprint, completion snapshots, deduplicated notifications, bounded histories, and validation.

API tests run WebApplicationFactory hosts against unique `sprintforge_test_...` MongoDB databases. They exercise real cookie/CSRF registration/login/logout, normalized email uniqueness, password/session hash storage, expiry independently of TTL, missing CSRF, foreign origin, oversized bodies, workspace isolation, viewer denial, owner protection, admin escalation denial, invitation email/expiry/replay checks, assignment validation, date/length/page limits, measured BSON capacity, and live/readiness probes.

Concurrency tests race two real HTTP writes with one version and require one success, one 409, one stored task, and exactly the matching activity records. Revocation tests verify a stale member cannot write or read after removal and active assignments are cleared atomically. SignalR tests use real authenticated clients over TestServer long polling, verify committed versions, reject unauthorized joins and anonymous connections, and reject rejoining after removal. The primary browser journey uses actual WebSockets through the Vite proxy.

An isolated resilience test replaces only the publication transport with a failing one, confirms the HTTP write remains successful, and reads its MongoDB records through another application host. A separate readiness test targets an unreachable database and checks 503 while liveness stays 200.

Frontend tests cover CSRF/If-Match headers, conflict propagation without replay, session expiry notification, real-count filtering, viewer controls, keyboard status movement, draft preservation on conflict, and dialog cancellation.

The Playwright journey uses two independent browser contexts with real accounts and no API interception. It creates Website Launch, privately invites a matching recipient, accepts, plans a sprint, creates three tasks, assigns one, observes live movement and comments, reloads, completes a sprint, reads actual dashboard history and inbox, revokes a member, checks denial, signs out and signs back in. It also checks mobile navigation, no document overflow at 360 px, auth layouts at 360/768/1440 px, keyboard focus, and an axe WCAG A/AA scan of the real board. Screenshots in `docs/screenshots/` are captured from this journey before isolated test database cleanup.

Native E2E starts API port 5085 and Vite port 5183 with a unique test database. Teardown verifies its test prefix before dropping that exact database. `E2E_BASE_URL` selects an existing deployment and disables local server startup and native database cleanup. Integration tests similarly guard their exact database name before cleanup. No development or production database is dropped.

Test outputs are under `backend/tests/*/TestResults/`, `frontend/test-results/`, and `frontend/playwright-report/` and are excluded from source control. See the root README for the final observed pass counts and container results.

## Observed result

The subsequent **30-user performance benchmark** is recorded separately in [12-load-test.md](12-load-test.md), with sanitized JSON and CSV results. It used 30 authenticated sessions, including three real browser witnesses, unchanged security limits, 120 seconds of paced editing/read traffic, and five same-version save bursts. It is additional to the 47 regression tests below; it does not represent 30 simultaneous successful writes or a production-capacity guarantee.

18 domain, 19 integration, 8 frontend, and 2 native browser tests passed with no skips. The 2 browser tests also passed against Docker/nginx. Docker images built, Compose services became ready, and `node scripts/smoke-containers.mjs` confirmed that a real session, task, version, and workspace survive restarting the API. The native start/stop helpers were executed successfully. Reconnection was exercised by changing a member role, which evicts its real transport connection; the client rejoins and refetches fresh data. No HTTP or WebSocket payload was mocked. Native E2E uses a separate Vite cache and bypasses the development process lock, so it can run alongside the main app.
