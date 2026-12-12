# SprintForge: 30-user load test

**Result: PASS.** Completed 12 December 2026 at 12:58 (Asia/Calcutta). Run ID: `0a1b7423d0e14e7d96cbaa496c39dc7a`.

The app served 30 independent authenticated users in one workspace. There were **0 unexpected HTTP responses**, **0 missing real-time notifications**, **0 missing data observations**, and **0 missing browser DOM updates**. These counts exclude correctly rejected stale edits and setup rate limiting, which are reported separately.

## What this test means

30 real accounts were registered, signed in, and invited through the application APIs into a private workspace with 30 tasks. Each account had its own real session cookie and a live SignalR connection. **27 clients exercised the protocol and normal 80 ms refetch debounce; 3 independent headless Chromium sessions ran the built React app.** This is a 30-session service test with browser witnesses, not 30 full browsers or 30 separate physical devices.

The database was isolated under the `sprintforge_test_load_` prefix. No application or authentication endpoint was mocked, no database fixture was directly seeded, and no rate limit was raised or disabled. The API and preview processes were stopped and the exact isolated database was dropped after the test. Cleanup: **confirmed**.

## Workload

- A simultaneous burst of 30 authenticated workspace reads.
- 120 staggered edits over a target 120-second interval: one edit per second, rotating between users. The measured steady window, including reader drain, was 121.92 seconds.
- Each user independently requested workspace, dashboard and inbox every 2 seconds: approximately 45 scheduled reads/second, in addition to the normal real-time workspace/inbox/list refresh traffic.
- 5 separate bursts of 30 simultaneous saves, all using the same workspace version and editing different tasks. Failed edits were **not** retried.
- 17062 measured HTTP requests in total; 125 committed updates; 3750 expected SignalR deliveries; 3750 expected fresh-data observations; 375 expected browser DOM observations.

## Steady editing with all users connected

| Measurement | Samples | Median | p95 | p99 | Maximum |
|---|---:|---:|---:|---:|---:|
| Successful saves | 120 | 12.49 ms | 50.31 ms | 87.83 ms | 230.13 ms |
| Successful HTTP reads | 16302 | 120.93 ms | 365.91 ms | 523.88 ms | 893.59 ms |
| SignalR delivery to other members | 3480 | 11.13 ms | 46.36 ms | 92.25 ms | 231.24 ms |
| Fresh workspace data at all clients | 3600 | 250.29 ms | 537.79 ms | 793.99 ms | 1093.18 ms |
| Task title updated in React DOM (browser witnesses) | 360 | 171.3 ms | 340.24 ms | 452.99 ms | 518.15 ms |

The steady phase completed 120 accepted saves, with 0 edit conflicts. Successful reads averaged approximately **133.71 requests/second**, counting both scheduled traffic and normal invalidation refreshes. This phase rereads the latest version immediately before each save; it measures a paced workload without deliberately stale drafts. Real task forms retain the version from when they opened, so simultaneous long-lived drafts can conflict even when their save clicks happen at different times.

## Everyone saves at once

Across 5 bursts: **5/150 saves succeeded; 145/150 returned HTTP 409** (96.67%). Each burst had exactly one successful write and 29 explicit conflicts. The stored workspace advanced by exactly one version per burst, retained exactly 30 unique ordered tasks, and contained only the winning edit from that burst.

This is the existing **workspace-wide compare-and-swap rule** working as implemented. Even edits to different tasks share one workspace version. The losing edits were rejected, not silently overwritten or falsely reported as saved. Users must review fresh data and retry. Therefore, fast delivery to 30 viewers does **not** mean the application accepts 30 simultaneous edits without interruption.

| Measurement | Samples | Median | p95 | p99 | Maximum |
|---|---:|---:|---:|---:|---:|
| Successful saves | 5 | 37.15 ms | 105.49 ms | 105.49 ms | 105.49 ms |
| Successful HTTP reads | 460 | 285.72 ms | 542.64 ms | 548.69 ms | 552.44 ms |
| SignalR delivery to other members | 145 | 35.42 ms | 103.5 ms | 109.43 ms | 110.4 ms |
| Fresh workspace data at all clients | 150 | 432.57 ms | 682.97 ms | 691.18 ms | 692.75 ms |
| Task title updated in React DOM (browser witnesses) | 15 | 268.1 ms | 537.22 ms | 537.22 ms | 537.22 ms |

Conflict responses: median **103.44 ms**, p95 **339.31 ms**. The successful edit from every burst reached every client and all browser witnesses.

## Rate limits during setup

There were **2 HTTP 429 responses during account/invitation provisioning**, outside the measured workload. The harness waited 61 seconds before retrying each limited operation. This preserves the real sign-in limit of 30 requests per IP per minute and invitation limit of 20 requests per account per minute. It also shows why provisioning 30 new teammates from one IP is deliberately throttled.

## Environment and measurement boundaries

- CPU: 11th Gen Intel(R) Core(TM) i5-11400H @ 2.70GHz; 12 logical processors.
- RAM: 15.73 GiB total; minimum sampled free memory 0.86 GiB. Other applications were not stopped.
- OS: win32 10.0.26300; Node v24.24.0; Chromium 160.0.8195.19.
- API: Release/net10.0, one process; real standalone local MongoDB; normal application security settings.
- Frontend: Built React application through Vite preview proxy. This uses the real compiled React app, rather than a synthetic page.
- Network: loopback HTTP and WebSockets on one laptop. The load generator, browsers, API and database share CPU and memory. No WAN, TLS, reverse-proxy deployment, distributed clients, or production sizing was measured.
- API process: 46.25 CPU seconds during the steady window; approximately 3.16% of total logical CPU capacity averaged over that interval; 129.68 MiB working set at the end. This does not include MongoDB, Chromium or the load-generator CPU.
- Every update latency starts just before the mutation HTTP request. SignalR timing ends at event receipt. Data timing ends when the updated snapshot is available to the client/harness. Protocol clients inspect the workspace after all three parallel refresh responses complete, which can slightly overestimate workspace-only availability. Browser timing ends when a React task-title DOM change is observed and delivered to the runner; it includes automation overhead and is **not a pixel-paint measurement**. A separate response-body observation may arrive after the DOM callback because it crosses the browser automation connection.
- p50/p95/p99 use the nearest-rank method. The burst DOM sample is small (15 observations). This is a short local benchmark, not an uptime guarantee, maximum-throughput claim or production SLA. The dataset has 30 tasks, not the 200-task workspace capacity or a long-lived maximum-size document.

## Reproduce

Use Node 24, .NET 10 and a local MongoDB service. From the repository root:

```powershell
dotnet build -c Release
cd frontend
npm ci
npm run build
npx playwright install chromium
cd ..
node scripts/load-test-30.mjs
node scripts/report-load-test.mjs
```

In this workspace, the portable runtime can run the harness with `./.tools/node_modules/node/bin/node.exe scripts/load-test-30.mjs`. The harness uses dedicated ports 5095/5195, creates a unique database, and refuses to run if those ports are occupied. The normal app is not used for fixture data.

Raw results and per-request/event/DOM observations: `artifacts/load-tests/0a1b7423d0e14e7d96cbaa496c39dc7a`. The sanitized aggregate is copied to [load-test-results.json](load-test-results.json), and table data to [load-test-summary.csv](load-test-summary.csv). Session tokens, passwords, CSRF values and invitation tokens are not included in these reports.
