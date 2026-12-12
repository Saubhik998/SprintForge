import assert from 'node:assert/strict'
import fs from 'node:fs'
import os from 'node:os'
import net from 'node:net'
import path from 'node:path'
import { randomBytes, randomUUID } from 'node:crypto'
import { spawn, execFile } from 'node:child_process'
import { promisify } from 'node:util'
import { fileURLToPath } from 'node:url'
import { performance } from 'node:perf_hooks'
import { chromium } from '../frontend/node_modules/playwright/index.mjs'
import signalR from '../frontend/node_modules/@microsoft/signalr/dist/cjs/index.js'
import { MongoClient } from '../frontend/node_modules/mongodb/lib/index.js'

const args = Object.fromEntries(
  process.argv.slice(2).map((a) => a.replace(/^--/, '').split('=')),
)
const userCount = Number(args.users ?? 30)
const seconds = Number(args.seconds ?? 120)
const burstRounds = Number(args['burst-rounds'] ?? 5)
const witnessCount = Math.min(userCount, Number(args['browser-witnesses'] ?? 3))
assert.ok(Number.isInteger(userCount) && userCount >= 2 && userCount <= 30)
assert.ok(Number.isInteger(seconds) && seconds >= 3 && seconds <= 600)
assert.ok(witnessCount >= 1 && witnessCount <= 3)
const root = fileURLToPath(new URL('..', import.meta.url))
const runId = randomUUID().replaceAll('-', '')
const prefix = `LT-${runId.slice(0, 8)}-`
const database = `sprintforge_test_load_${runId}`
const origin = 'http://localhost:5195'
const apiOrigin = 'http://127.0.0.1:5095'
const output = path.join(root, 'artifacts', 'load-tests', runId)
fs.mkdirSync(output, { recursive: true })
const delay = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const execute = promisify(execFile)
let phase = 'startup',
  sequence = 0,
  runningReads = false,
  report
const startedAt = new Date().toISOString()
const requests = [],
  faults = [],
  setupThrottle = [],
  markers = new Map(),
  versions = new Map(),
  children = [],
  hubs = [],
  contexts = []
let browser, browserServer, workspace, clients, apiProcess, systemTimer
const freeMemory = []
const progress = (message) =>
  console.log(`[${new Date().toISOString()}] ${message}`)
function route(value) {
  return new URL(value, origin).pathname
    .replace(/\/workspaces\/[^/]+/g, '/workspaces/:id')
    .replace(/\/(tasks|members|invites|sprints)\/[^/]+/g, '/$1/:id')
}
function recordRequest(row) {
  requests.push(row)
}
function failure(message) {
  faults.push({ phase, message })
  progress(`FAIL: ${message}`)
}
async function waitFor(predicate, message, timeout = 15000) {
  const until = performance.now() + timeout
  while (performance.now() < until) {
    if (await predicate()) return
    await delay(100)
  }
  throw new Error(message)
}
async function freePort(port) {
  await new Promise((resolve, reject) => {
    const server = net.createServer()
    server.once('error', reject)
    server.listen(port, 'localhost', () => server.close(resolve))
  })
}
async function launch(command, argv, cwd, env, name) {
  const log = fs.openSync(path.join(output, `${name}.log`), 'w')
  const child = spawn(command, argv, {
    cwd,
    env: { ...process.env, ...env },
    windowsHide: true,
    stdio: ['ignore', log, log],
  })
  fs.closeSync(log)
  children.push(child)
  await new Promise((resolve, reject) => {
    child.once('spawn', resolve)
    child.once('error', reject)
  })
  return child
}
async function processStats(pid) {
  if (os.platform() !== 'win32') return null
  const { stdout } = await execute(
    'powershell.exe',
    [
      '-NoProfile',
      '-Command',
      `Get-Process -Id ${Number(pid)} | Select-Object CPU,WorkingSet64,PeakWorkingSet64 | ConvertTo-Json -Compress`,
    ],
    { windowsHide: true },
  )
  return JSON.parse(stdout)
}
class Client {
  constructor(index) {
    this.index = index
    this.cookies = new Map()
    this.csrf = undefined
    this.witness = false
    this.lastVersion = 0
  }
  cookieHeader() {
    return [...this.cookies]
      .map(([name, value]) => `${name}=${value}`)
      .join('; ')
  }
  async request(
    url,
    method = 'GET',
    body,
    version,
    category = phase,
    allowProvisionRetry = false,
  ) {
    const began = performance.now()
    try {
      const response = await fetch(`${origin}/api${url}`, {
        method,
        headers: {
          Cookie: this.cookieHeader(),
          Origin: origin,
          ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
          ...(method !== 'GET' ? { 'X-CSRF-TOKEN': this.csrf ?? '' } : {}),
          ...(version !== undefined ? { 'If-Match': `"${version}"` } : {}),
        },
        ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
        signal: AbortSignal.timeout(15000),
      })
      for (const value of response.headers.getSetCookie()) {
        const pair = value.split(';')[0],
          split = pair.indexOf('=')
        this.cookies.set(pair.slice(0, split), pair.slice(split + 1))
      }
      const data = await response.json()
      recordRequest({
        phase: category,
        source: 'protocol',
        user: this.index,
        method,
        route: route(`/api${url}`),
        status: response.status,
        ms: performance.now() - began,
      })
      if (response.status === 429 && allowProvisionRetry) {
        setupThrottle.push({
          operation: route(`/api${url}`),
          at: new Date().toISOString(),
          waitMs: 61000,
        })
        progress(
          `Provisioning reached the normal ${route(`/api${url}`)} rate limit; waiting for its next minute window.`,
        )
        for (let tick = 0; tick < 61; tick++) {
          await delay(1000)
          if (tick === 29)
            progress(
              'Provisioning cooldown: 31 seconds remaining; limits are unchanged.',
            )
        }
        return this.request(url, method, body, version, category, true)
      }
      return { status: response.status, data }
    } catch (error) {
      recordRequest({
        phase: category,
        source: 'protocol',
        user: this.index,
        method,
        route: route(`/api${url}`),
        status: 0,
        ms: performance.now() - began,
      })
      throw error
    }
  }
  async ok(...args) {
    const result = await this.request(...args)
    assert.ok(
      result.status >= 200 && result.status < 300,
      `${args[1] ?? 'GET'} ${route(`/api${args[0]}`)} returned ${result.status}: ${result.data.code ?? ''}`,
    )
    return result.data
  }
  async csrfToken() {
    this.csrf = (await this.ok('/auth/csrf')).token
  }
}
function newMarker(actor, category) {
  const marker = `${prefix}${String(++sequence).padStart(6, '0')}`
  const row = {
    marker,
    actor: actor.index,
    phase: category,
    began: performance.now(),
    committed: false,
    available: new Map(),
    painted: new Map(),
  }
  markers.set(marker, row)
  return row
}
function inspect(client, snapshot) {
  client.lastVersion = Math.max(client.lastVersion, snapshot.version)
  for (const task of snapshot.board.tasks) {
    const marker = markers.get(task.title)
    if (marker && !marker.available.has(client.index))
      marker.available.set(client.index, performance.now() - marker.began)
  }
}
function onVersion(client, payload) {
  const row = versions.get(payload.version)
  if (row && !row.received.has(client.index))
    row.received.set(client.index, performance.now() - row.began)
}
function fields(client, title) {
  return {
    title,
    description: 'Isolated 30-user load-test task.',
    assigneeId: client.user.id,
    priority: 'Medium',
    estimate: 1,
    dueAt: null,
    sprintId: null,
  }
}
async function refreshClient(client) {
  if (client.witness) return
  try {
    const [snapshot] = await Promise.all([
      client.ok(`/workspaces/${workspace.id}`),
      client.ok(`/workspaces/${workspace.id}/notifications`),
      client.ok('/workspaces'),
    ])
    inspect(client, snapshot)
  } catch (error) {
    if (runningReads) failure(`User ${client.index} refresh: ${error.message}`)
  }
}
function allObserved(marker) {
  return (
    marker.available.size === userCount && marker.painted.size === witnessCount
  )
}
function summary(values) {
  const sorted = values.filter(Number.isFinite).sort((a, b) => a - b)
  const percentile = (p) =>
    sorted.length
      ? Number(sorted[Math.max(0, Math.ceil(sorted.length * p) - 1)].toFixed(2))
      : null
  return {
    count: sorted.length,
    minMs: percentile(0),
    p50Ms: percentile(0.5),
    p95Ms: percentile(0.95),
    p99Ms: percentile(0.99),
    maxMs: percentile(1),
  }
}
const relevant = (value) => ['read-burst', 'steady', 'burst'].includes(value)
async function paintWitness(client) {
  const context = await browser.newContext({
    viewport: { width: 1280, height: 900 },
  })
  contexts.push(context)
  await context.addCookies(
    [...client.cookies].map(([name, value]) => ({
      name,
      value,
      url: origin,
      httpOnly: true,
      sameSite: name === 'sf_csrf' ? 'Strict' : 'Lax',
    })),
  )
  const page = await context.newPage()
  client.page = page
  const timings = new WeakMap()
  page.on('request', (request) =>
    timings.set(request, { phase, began: performance.now() }),
  )
  page.on('requestfinished', async (request) => {
    if (!new URL(request.url()).pathname.startsWith('/api/')) return
    const meta = timings.get(request)
    try {
      const response = await request.response()
      recordRequest({
        phase: meta.phase,
        source: 'browser',
        user: client.index,
        method: request.method(),
        route: route(request.url()),
        status: response.status(),
        ms: performance.now() - meta.began,
      })
    } catch {}
  })
  page.on('requestfailed', (request) => {
    if (
      relevant(phase) &&
      new URL(request.url()).pathname.startsWith('/api/') &&
      request.failure()?.errorText !== 'net::ERR_ABORTED'
    )
      failure(`Browser ${client.index} request failed: ${route(request.url())}`)
  })
  page.on('response', async (response) => {
    if (
      new URL(response.url()).pathname !== `/api/workspaces/${workspace.id}` ||
      response.status() !== 200
    )
      return
    try {
      inspect(client, await response.json())
    } catch {}
  })
  page.on('websocket', (socket) => {
    if (!socket.url().includes('/hubs/workspaces')) return
    socket.on('framereceived', (event) => {
      for (const frame of String(event.payload)
        .split('\u001e')
        .filter(Boolean)) {
        try {
          const message = JSON.parse(frame)
          if (message.target === 'WorkspaceChanged')
            onVersion(client, message.arguments[0])
        } catch {}
      }
    })
  })
  await page.exposeBinding('loadTestPaint', (_, marker) => {
    const row = markers.get(marker)
    if (row && !row.painted.has(client.index))
      row.painted.set(client.index, performance.now() - row.began)
  })
  await page.goto(`${origin}/workspaces/${workspace.id}/board`)
  await page.locator('.connection.connected').waitFor({ timeout: 30000 })
  await page.evaluate((prefix) => {
    const seen = new Set()
    const scan = () => {
      for (const node of document.querySelectorAll('.task-title')) {
        const value = node.textContent
        if (value.startsWith(prefix) && !seen.has(value)) {
          seen.add(value)
          void window.loadTestPaint(value)
        }
      }
    }
    new MutationObserver(scan).observe(document.querySelector('.board'), {
      subtree: true,
      childList: true,
      characterData: true,
    })
    scan()
  }, prefix)
}

try {
  progress(
    `Starting isolated test: ${userCount} accounts, ${witnessCount} real browser witnesses, ${seconds}s steady load, ${burstRounds} simultaneous-save bursts.`,
  )
  await freePort(5095)
  await freePort(5195)
  const assembly = path.join(
    root,
    'backend/src/SprintForge.Api/bin/Release/net10.0/SprintForge.Api.dll',
  )
  assert.ok(
    fs.existsSync(assembly) &&
      fs.existsSync(path.join(root, 'frontend/dist/index.html')),
    'Build Release API and frontend first.',
  )
  apiProcess = await launch(
    'dotnet',
    [assembly, '--urls', apiOrigin],
    path.dirname(assembly),
    {
      ASPNETCORE_ENVIRONMENT: 'Development',
      Mongo__ConnectionString: 'mongodb://127.0.0.1:27017',
      Mongo__Database: database,
      App__AllowedOrigin: origin,
    },
    'api',
  )
  await launch(
    process.execPath,
    [
      path.join(root, 'frontend/node_modules/vite/bin/vite.js'),
      'preview',
      '--host',
      'localhost',
      '--port',
      '5195',
      '--strictPort',
      '--bypass-lock',
    ],
    path.join(root, 'frontend'),
    { API_PROXY_TARGET: apiOrigin },
    'frontend',
  )
  await waitFor(
    async () => {
      try {
        return (await fetch(`${origin}/health/ready`)).ok
      } catch {
        return false
      }
    },
    'Isolated API/production preview failed to become ready.',
    30000,
  )
  phase = 'provisioning'
  clients = Array.from({ length: userCount }, (_, i) => new Client(i))
  const password = randomBytes(24).toString('base64url')
  for (const client of clients) {
    client.email = `load-${runId}-${client.index}@example.test`
    await client.csrfToken()
    await client.ok(
      '/auth/register',
      'POST',
      {
        email: client.email,
        password,
        displayName: `Load user ${client.index + 1}`,
      },
      undefined,
      phase,
      true,
    )
    client.user = await client.ok(
      '/auth/login',
      'POST',
      { email: client.email, password },
      undefined,
      phase,
      true,
    )
    await client.csrfToken()
    if ((client.index + 1) % 5 === 0)
      progress(
        `${client.index + 1}/${userCount} real accounts registered and authenticated.`,
      )
  }
  const owner = clients[0]
  workspace = await owner.ok('/workspaces', 'POST', {
    name: 'Isolated 30-user load test',
  })
  for (const client of clients.slice(1)) {
    const invite = await owner.ok(
      `/workspaces/${workspace.id}/invites`,
      'POST',
      { email: client.email, role: 'Member' },
      workspace.version,
      phase,
      true,
    )
    workspace = await client.ok('/invites/accept', 'POST', {
      workspaceId: workspace.id,
      token: invite.token,
    })
  }
  assert.equal(workspace.members.length, userCount)
  for (const client of clients) {
    workspace = await owner.ok(
      `/workspaces/${workspace.id}/tasks`,
      'POST',
      fields(client, `Load task ${client.index + 1}`),
      workspace.version,
    )
    client.taskId = workspace.board.tasks.at(-1).id
  }
  const witnessIndices = new Set(
    Array.from({ length: witnessCount }, (_, i) =>
      Math.round((i * (userCount - 1)) / Math.max(1, witnessCount - 1)),
    ),
  )
  browserServer = await chromium.launchServer({ headless: true })
  browser = await chromium.connect(browserServer.wsEndpoint())
  phase = 'connecting'
  for (const client of clients) {
    client.lastVersion = workspace.version
    client.witness = witnessIndices.has(client.index)
    if (client.witness) await paintWitness(client)
    else {
      const hub = new signalR.HubConnectionBuilder()
        .withUrl(`${origin}/hubs/workspaces`, {
          transport: signalR.HttpTransportType.WebSockets,
          headers: { Cookie: client.cookieHeader(), Origin: origin },
        })
        .withAutomaticReconnect([0, 2000, 5000, 10000])
        .configureLogging(signalR.LogLevel.None)
        .build()
      client.hub = hub
      hubs.push(hub)
      hub.on('WorkspaceChanged', (payload) => {
        onVersion(client, payload)
        if (
          payload.workspaceId === workspace.id &&
          payload.version > client.lastVersion
        ) {
          clearTimeout(client.refreshTimer)
          client.refreshTimer = setTimeout(() => void refreshClient(client), 80)
        }
      })
      hub.onreconnecting(() => {
        if (relevant(phase))
          failure(`Unexpected reconnect for protocol user ${client.index}.`)
      })
      await hub.start()
      assert.equal(
        await hub.invoke('JoinWorkspace', workspace.id),
        workspace.version,
      )
    }
  }
  progress(
    `${userCount}/${userCount} authenticated users joined one workspace over live WebSockets.`,
  )
  phase = 'warmup'
  runningReads = true
  await Promise.all(clients.filter((c) => !c.witness).map(refreshClient))
  await delay(2000)
  phase = 'read-burst'
  await Promise.all(clients.map((c) => c.ok(`/workspaces/${workspace.id}`)))
  phase = 'steady'
  const cpuStart = await processStats(apiProcess.pid),
    steadyStart = performance.now()
  systemTimer = setInterval(() => {
    freeMemory.push(os.freemem())
    progress(
      `Steady workload: ${Math.round((performance.now() - steadyStart) / 1000)}s, ${[...markers.values()].filter((m) => m.committed).length} saves committed, ${faults.length} unexpected errors.`,
    )
  }, 15000)
  const readers = clients.map(async (client) => {
    await delay((client.index * 2000) / userCount)
    while (runningReads) {
      const began = performance.now()
      try {
        await Promise.all([
          client.ok(`/workspaces/${workspace.id}`),
          client.ok(`/workspaces/${workspace.id}/dashboard`),
          client.ok(`/workspaces/${workspace.id}/notifications`),
        ])
      } catch (error) {
        failure(`Reader ${client.index}: ${error.message}`)
      }
      await delay(Math.max(0, 2000 - (performance.now() - began)))
    }
  })
  for (let tick = 0; tick < seconds; tick++) {
    const client = clients[tick % userCount]
    const snapshot = await client.ok(`/workspaces/${workspace.id}`)
    const row = newMarker(client, phase)
    versions.set(snapshot.version + 1, {
      phase,
      began: row.began,
      actor: client.index,
      received: new Map(),
    })
    const result = await client.request(
      `/workspaces/${workspace.id}/tasks/${client.taskId}`,
      'PATCH',
      fields(client, row.marker),
      snapshot.version,
    )
    if (result.status === 200) {
      row.committed = true
      workspace = result.data
    } else failure(`Staggered save unexpectedly returned ${result.status}.`)
    await delay(
      Math.max(0, steadyStart + (tick + 1) * 1000 - performance.now()),
    )
  }
  runningReads = false
  await Promise.all(readers)
  clearInterval(systemTimer)
  const steadyDurationMs = performance.now() - steadyStart,
    cpuEnd = await processStats(apiProcess.pid)
  await waitFor(
    () => [...markers.values()].filter((m) => m.committed).every(allObserved),
    'Some sustained updates did not reach every client and browser witness.',
    15000,
  )
  phase = 'burst'
  const bursts = []
  for (let round = 0; round < burstRounds; round++) {
    workspace = await owner.ok(`/workspaces/${workspace.id}`)
    const expected = workspace.version,
      began = performance.now()
    const version = { phase, began, actor: null, received: new Map() }
    versions.set(expected + 1, version)
    const attempts = clients.map((client) => ({
      client,
      row: newMarker(client, phase),
    }))
    const results = await Promise.all(
      attempts.map(async ({ client, row }) => ({
        client,
        row,
        result: await client.request(
          `/workspaces/${workspace.id}/tasks/${client.taskId}`,
          'PATCH',
          fields(client, row.marker),
          expected,
        ),
      })),
    )
    const winners = results.filter((r) => r.result.status === 200),
      conflicts = results.filter((r) => r.result.status === 409)
    assert.equal(
      winners.length,
      1,
      'A same-version burst must have exactly one winner.',
    )
    assert.equal(
      conflicts.length,
      userCount - 1,
      'Other writes must be explicit version conflicts.',
    )
    const winner = winners[0]
    winner.row.committed = true
    version.actor = winner.client.index
    workspace = winner.result.data
    const persisted = await owner.ok(`/workspaces/${workspace.id}`)
    assert.equal(persisted.version, expected + 1)
    assert.equal(
      persisted.board.tasks.filter((t) =>
        attempts.some((a) => a.row.marker === t.title),
      ).length,
      1,
    )
    assert.equal(persisted.board.tasks.length, userCount)
    await waitFor(
      () => allObserved(winner.row),
      'Burst winner was not observed by all clients.',
      15000,
    )
    bursts.push({
      round: round + 1,
      attempted: userCount,
      accepted: 1,
      conflicts: conflicts.length,
      elapsedMs: performance.now() - began,
    })
    progress(
      `Simultaneous-save burst ${round + 1}/${burstRounds}: 1 accepted, ${conflicts.length} correct 409 conflicts; all observers synchronized.`,
    )
    await delay(250)
  }
  phase = 'verification'
  workspace = await owner.ok(`/workspaces/${workspace.id}`)
  assert.equal(workspace.members.length, userCount)
  assert.equal(workspace.board.tasks.length, userCount)
  const ids = workspace.board.columns.flatMap((c) => c.taskIds)
  assert.equal(ids.length, userCount)
  assert.equal(new Set(ids).size, userCount)
  const committed = [...markers.values()].filter((m) => m.committed)
  const eventRows = [...versions.values()]
  const missingEvents = eventRows.reduce(
    (n, r) => n + userCount - r.received.size,
    0,
  )
  const missingData = committed.reduce(
    (n, r) => n + userCount - r.available.size,
    0,
  )
  const missingPaint = committed.reduce(
    (n, r) => n + witnessCount - r.painted.size,
    0,
  )
  const measured = requests.filter((r) => relevant(r.phase))
  const unexpected = measured.filter(
    (r) =>
      r.status < 200 ||
      (r.status >= 400 && !(r.phase === 'burst' && r.status === 409)),
  )
  const measuredLatencies = (category) => ({
    writeAccepted: summary(
      measured
        .filter(
          (r) =>
            r.phase === category && r.method === 'PATCH' && r.status === 200,
        )
        .map((r) => r.ms),
    ),
    writeConflict: summary(
      measured
        .filter((r) => r.phase === category && r.status === 409)
        .map((r) => r.ms),
    ),
    reads: summary(
      measured
        .filter(
          (r) => r.phase === category && r.method === 'GET' && r.status === 200,
        )
        .map((r) => r.ms),
    ),
    signalROtherUsers: summary(
      eventRows
        .filter((r) => r.phase === category)
        .flatMap((r) =>
          [...r.received]
            .filter(([user]) => user !== r.actor)
            .map(([, ms]) => ms),
        ),
    ),
    dataAvailableAllUsers: summary(
      committed
        .filter((r) => r.phase === category)
        .flatMap((r) => [...r.available.values()]),
    ),
    renderedBrowserWitnesses: summary(
      committed
        .filter((r) => r.phase === category)
        .flatMap((r) => [...r.painted.values()]),
    ),
  })
  report = {
    status:
      faults.length ||
      unexpected.length ||
      missingEvents ||
      missingData ||
      missingPaint
        ? 'FAIL'
        : 'PASS',
    runId,
    startedAt,
    completedAt: new Date().toISOString(),
    environment: {
      os: `${os.platform()} ${os.release()}`,
      cpu: os.cpus()[0].model,
      logicalProcessors: os.cpus().length,
      totalRamGiB: os.totalmem() / 1024 ** 3,
      minimumFreeRamGiB: Math.min(os.freemem(), ...freeMemory) / 1024 ** 3,
      node: process.version,
      browsers: browser.version(),
      apiBuild: 'Release/net10.0',
      frontend: 'Built React application through Vite preview proxy',
      transport: 'WebSockets',
      topology:
        'One laptop: load generator, browsers, API and standalone MongoDB; loopback HTTP; no TLS or WAN',
      apiCpuBefore: cpuStart,
      apiCpuAfter: cpuEnd,
    },
    configuration: {
      users: userCount,
      protocolClients: userCount - witnessCount,
      realBrowserWitnesses: witnessCount,
      initialTasks: userCount,
      targetWritesPerSecond: 1,
      steadySecondsRequested: seconds,
      steadyDurationMs,
      backgroundReadEndpointsPerUser: 3,
      backgroundReadIntervalMs: 2000,
      observerDebounceMs: 80,
      burstRounds,
      securityLimitsUnchanged: true,
    },
    steady: measuredLatencies('steady'),
    burst: measuredLatencies('burst'),
    readBurst: measuredLatencies('read-burst'),
    bursts,
    counts: {
      measuredRequests: measured.length,
      acceptedSaves: committed.length,
      expectedSignalREvents: eventRows.length * userCount,
      missingSignalREvents: missingEvents,
      expectedDataObservations: committed.length * userCount,
      missingDataObservations: missingData,
      expectedBrowserRenders: committed.length * witnessCount,
      missingBrowserRenders: missingPaint,
      unexpectedResponses: unexpected.length,
      setup429Responses: setupThrottle.length,
    },
    setupThrottle,
    unexpectedResponses: unexpected,
    faults,
    methodology: [
      'Requests use real registration, login cookies, CSRF, invitations and MongoDB; no API, DB or WebSocket mock and no security-limit changes.',
      '27 protocol clients (at default size) mirror the real 80 ms debounce and workspace/inbox/list refetch. Three real React browser sessions measure visible task titles.',
      'Thirty readers each request workspace, dashboard and inbox every two seconds in addition to normal real-time invalidation refetches.',
      'Sustained edits are paced at one per second across users. Bursts start all users from the identical workspace version; conflicts are not retried.',
      'Latency starts immediately before the authenticated mutation request. Browser rendering includes delivery of the DOM-observer callback to the automation runner. This is not WAN or 30-renderer-device testing.',
      'p50/p95/p99 use nearest-rank percentiles. Missing observations and unexpected statuses fail the test.',
    ],
  }
  fs.writeFileSync(
    path.join(output, 'observations.json'),
    JSON.stringify(
      {
        requests,
        markers: committed.map((r) => ({
          ...r,
          available: [...r.available],
          painted: [...r.painted],
        })),
        events: eventRows.map((r) => ({ ...r, received: [...r.received] })),
      },
      null,
      2,
    ),
  )
} catch (error) {
  failure(error.stack ?? error.message)
  report = {
    status: 'FAIL',
    runId,
    startedAt,
    completedAt: new Date().toISOString(),
    phase,
    faults,
    requestCount: requests.length,
    setupThrottle,
  }
  fs.writeFileSync(
    path.join(output, 'failed-requests.json'),
    JSON.stringify(requests, null, 2),
  )
} finally {
  phase = 'cleanup'
  runningReads = false
  clearInterval(systemTimer)
  for (const client of clients ?? []) clearTimeout(client.refreshTimer)
  await Promise.allSettled(hubs.map((h) => h.stop()))
  await browser?.close().catch(() => {})
  await browserServer?.close().catch(() => {})
  for (const child of children) {
    if (child.exitCode == null) child.kill()
  }
  await delay(500)
  try {
    assert.ok(
      database.startsWith('sprintforge_test_load_') && database.endsWith(runId),
      'Refusing to clean a non-test database.',
    )
    const mongo = new MongoClient('mongodb://127.0.0.1:27017')
    try {
      await mongo.connect()
      await mongo.db(database).dropDatabase()
      report.cleanup = {
        isolatedDatabaseDropped: true,
        childProcessesStopped: true,
      }
    } finally {
      await mongo.close()
    }
  } catch (error) {
    report.cleanup = { error: error.message }
    report.status = 'FAIL'
  }
  fs.writeFileSync(
    path.join(output, 'results.json'),
    JSON.stringify(report, null, 2),
  )
  fs.writeFileSync(
    path.join(root, 'artifacts/load-tests/latest.json'),
    JSON.stringify(
      {
        runId,
        results: path.relative(root, path.join(output, 'results.json')),
      },
      null,
      2,
    ),
  )
  progress(
    `${report.status}: results saved to ${path.relative(root, path.join(output, 'results.json'))}`,
  )
  if (report.steady)
    console.log(
      JSON.stringify(
        { counts: report.counts, steady: report.steady, burst: report.burst },
        null,
        2,
      ),
    )
  process.exitCode = report.status === 'PASS' ? 0 : 1
}
