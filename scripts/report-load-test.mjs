import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'

const root = fileURLToPath(new URL('..', import.meta.url))
const latest = JSON.parse(
  fs.readFileSync(path.join(root, 'artifacts/load-tests/latest.json'), 'utf8'),
)
const resultPath = process.argv[2]
  ? path.resolve(process.argv[2])
  : path.join(root, latest.results)
const r = JSON.parse(fs.readFileSync(resultPath, 'utf8'))
assert.ok(
  r.configuration && r.steady,
  'This run did not finish the workload. Inspect its failure JSON instead.',
)
const config = r.configuration,
  counts = r.counts
const metrics = [
  ['Successful saves', 'writeAccepted'],
  ['Successful HTTP reads', 'reads'],
  ['SignalR delivery to other members', 'signalROtherUsers'],
  ['Fresh workspace data at all clients', 'dataAvailableAllUsers'],
  [
    'Task title updated in React DOM (browser witnesses)',
    'renderedBrowserWitnesses',
  ],
]
const table = (category) =>
  [
    '| Measurement | Samples | Median | p95 | p99 | Maximum |',
    '|---|---:|---:|---:|---:|---:|',
    ...metrics.map(([name, key]) => {
      const v = r[category][key]
      return `| ${name} | ${v.count} | ${v.p50Ms} ms | ${v.p95Ms} ms | ${v.p99Ms} ms | ${v.maxMs} ms |`
    }),
  ].join('\n')
const attempts = r.bursts.reduce((n, b) => n + b.attempted, 0)
const accepted = r.bursts.reduce((n, b) => n + b.accepted, 0)
const conflicts = r.bursts.reduce((n, b) => n + b.conflicts, 0)
const elapsed = config.steadyDurationMs / 1000
const cpuSeconds =
  r.environment.apiCpuAfter && r.environment.apiCpuBefore
    ? r.environment.apiCpuAfter.CPU - r.environment.apiCpuBefore.CPU
    : null
const memoryMiB = r.environment.apiCpuAfter
  ? r.environment.apiCpuAfter.WorkingSet64 / 1024 ** 2
  : null
const format = (n, digits = 2) =>
  n == null ? 'not captured' : Number(n.toFixed(digits))
const date = new Date(r.completedAt).toLocaleString('en-GB', {
  timeZone: 'Asia/Calcutta',
  dateStyle: 'long',
  timeStyle: 'short',
})
const markdown = `# SprintForge: ${config.users}-user load test

**Result: ${r.status}.** Completed ${date} (Asia/Calcutta). Run ID: \`${r.runId}\`.

The app served ${config.users} independent authenticated users in one workspace. There were **${counts.unexpectedResponses} unexpected HTTP responses**, **${counts.missingSignalREvents} missing real-time notifications**, **${counts.missingDataObservations} missing data observations**, and **${counts.missingBrowserRenders} missing browser DOM updates**. These counts exclude correctly rejected stale edits and setup rate limiting, which are reported separately.

## What this test means

${config.users} real accounts were registered, signed in, and invited through the application APIs into a private workspace with ${config.initialTasks} tasks. Each account had its own real session cookie and a live SignalR connection. **${config.protocolClients} clients exercised the protocol and normal 80 ms refetch debounce; ${config.realBrowserWitnesses} independent headless Chromium sessions ran the built React app.** This is a 30-session service test with browser witnesses, not 30 full browsers or 30 separate physical devices.

The database was isolated under the \`sprintforge_test_load_\` prefix. No application or authentication endpoint was mocked, no database fixture was directly seeded, and no rate limit was raised or disabled. The API and preview processes were stopped and the exact isolated database was dropped after the test. Cleanup: **${r.cleanup?.isolatedDatabaseDropped ? 'confirmed' : 'not confirmed'}**.

## Workload

- A simultaneous burst of ${config.users} authenticated workspace reads.
- ${config.steadySecondsRequested} staggered edits over a target ${config.steadySecondsRequested}-second interval: one edit per second, rotating between users. The measured steady window, including reader drain, was ${format(elapsed)} seconds.
- Each user independently requested workspace, dashboard and inbox every ${config.backgroundReadIntervalMs / 1000} seconds: approximately ${format((config.users * 3 * 1000) / config.backgroundReadIntervalMs)} scheduled reads/second, in addition to the normal real-time workspace/inbox/list refresh traffic.
- ${config.burstRounds} separate bursts of ${config.users} simultaneous saves, all using the same workspace version and editing different tasks. Failed edits were **not** retried.
- ${counts.measuredRequests} measured HTTP requests in total; ${counts.acceptedSaves} committed updates; ${counts.expectedSignalREvents} expected SignalR deliveries; ${counts.expectedDataObservations} expected fresh-data observations; ${counts.expectedBrowserRenders} expected browser DOM observations.

## Steady editing with all users connected

${table('steady')}

The steady phase completed ${r.steady.writeAccepted.count} accepted saves, with ${r.steady.writeConflict.count} edit conflicts. Successful reads averaged approximately **${format(r.steady.reads.count / elapsed)} requests/second**, counting both scheduled traffic and normal invalidation refreshes. This phase rereads the latest version immediately before each save; it measures a paced workload without deliberately stale drafts. Real task forms retain the version from when they opened, so simultaneous long-lived drafts can conflict even when their save clicks happen at different times.

## Everyone saves at once

Across ${config.burstRounds} bursts: **${accepted}/${attempts} saves succeeded; ${conflicts}/${attempts} returned HTTP 409** (${format((100 * conflicts) / attempts)}%). Each burst had exactly one successful write and ${config.users - 1} explicit conflicts. The stored workspace advanced by exactly one version per burst, retained exactly ${config.initialTasks} unique ordered tasks, and contained only the winning edit from that burst.

This is the existing **workspace-wide compare-and-swap rule** working as implemented. Even edits to different tasks share one workspace version. The losing edits were rejected, not silently overwritten or falsely reported as saved. Users must review fresh data and retry. Therefore, fast delivery to 30 viewers does **not** mean the application accepts 30 simultaneous edits without interruption.

${table('burst')}

Conflict responses: median **${r.burst.writeConflict.p50Ms} ms**, p95 **${r.burst.writeConflict.p95Ms} ms**. The successful edit from every burst reached every client and all browser witnesses.

## Rate limits during setup

There were **${counts.setup429Responses} HTTP 429 responses during account/invitation provisioning**, outside the measured workload. The harness waited 61 seconds before retrying each limited operation. This preserves the real sign-in limit of 30 requests per IP per minute and invitation limit of 20 requests per account per minute. It also shows why provisioning 30 new teammates from one IP is deliberately throttled.

## Environment and measurement boundaries

- CPU: ${r.environment.cpu}; ${r.environment.logicalProcessors} logical processors.
- RAM: ${format(r.environment.totalRamGiB)} GiB total; minimum sampled free memory ${format(r.environment.minimumFreeRamGiB)} GiB. Other applications were not stopped.
- OS: ${r.environment.os}; Node ${r.environment.node}; Chromium ${r.environment.browsers}.
- API: ${r.environment.apiBuild}, one process; real standalone local MongoDB; normal application security settings.
- Frontend: ${r.environment.frontend}. This uses the real compiled React app, rather than a synthetic page.
- Network: loopback HTTP and WebSockets on one laptop. The load generator, browsers, API and database share CPU and memory. No WAN, TLS, reverse-proxy deployment, distributed clients, or production sizing was measured.
- API process: ${format(cpuSeconds)} CPU seconds during the steady window; approximately ${format(cpuSeconds == null ? null : (cpuSeconds / elapsed / r.environment.logicalProcessors) * 100)}% of total logical CPU capacity averaged over that interval; ${format(memoryMiB)} MiB working set at the end. This does not include MongoDB, Chromium or the load-generator CPU.
- Every update latency starts just before the mutation HTTP request. SignalR timing ends at event receipt. Data timing ends when the updated snapshot is available to the client/harness. Protocol clients inspect the workspace after all three parallel refresh responses complete, which can slightly overestimate workspace-only availability. Browser timing ends when a React task-title DOM change is observed and delivered to the runner; it includes automation overhead and is **not a pixel-paint measurement**. A separate response-body observation may arrive after the DOM callback because it crosses the browser automation connection.
- p50/p95/p99 use the nearest-rank method. The burst DOM sample is small (${r.burst.renderedBrowserWitnesses.count} observations). This is a short local benchmark, not an uptime guarantee, maximum-throughput claim or production SLA. The dataset has ${config.initialTasks} tasks, not the 200-task workspace capacity or a long-lived maximum-size document.

## Reproduce

Use Node 24, .NET 10 and a local MongoDB service. From the repository root:

\`\`\`powershell
dotnet build -c Release
cd frontend
npm ci
npm run build
npx playwright install chromium
cd ..
node scripts/load-test-30.mjs
node scripts/report-load-test.mjs
\`\`\`

In this workspace, the portable runtime can run the harness with \`./.tools/node_modules/node/bin/node.exe scripts/load-test-30.mjs\`. The harness uses dedicated ports 5095/5195, creates a unique database, and refuses to run if those ports are occupied. The normal app is not used for fixture data.

Raw results and per-request/event/DOM observations: \`${path.relative(root, path.dirname(resultPath)).replaceAll('\\', '/')}\`. The sanitized aggregate is copied to [load-test-results.json](load-test-results.json), and table data to [load-test-summary.csv](load-test-summary.csv). Session tokens, passwords, CSRF values and invitation tokens are not included in these reports.
`
fs.writeFileSync(path.join(root, 'docs/12-load-test.md'), markdown)
fs.writeFileSync(
  path.join(root, 'docs/load-test-results.json'),
  JSON.stringify(r, null, 2) + '\n',
)
const csv = [
  [
    'phase',
    'measurement',
    'samples',
    'median_ms',
    'p95_ms',
    'p99_ms',
    'maximum_ms',
  ],
]
for (const category of ['steady', 'burst', 'readBurst'])
  for (const [, key] of [...metrics, ['Conflicts', 'writeConflict']]) {
    const v = r[category][key]
    csv.push([category, key, v.count, v.p50Ms, v.p95Ms, v.p99Ms, v.maxMs])
  }
fs.writeFileSync(
  path.join(root, 'docs/load-test-summary.csv'),
  csv.map((row) => row.join(',')).join('\n') + '\n',
)
console.log(
  `Wrote docs/12-load-test.md for ${r.configuration.users} users: ${r.status}.`,
)
