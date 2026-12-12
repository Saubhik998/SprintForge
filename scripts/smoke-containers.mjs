// Run against this repository's loopback Docker Compose stack only.
import assert from 'node:assert/strict'
import { randomUUID, randomBytes } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const origin = 'http://localhost:8080'
const cookies = new Map()
let csrf
async function request(path, method = 'GET', body, version) {
  const response = await fetch(`${origin}${path}`, {
    method,
    headers: {
      Cookie: [...cookies].map(([name, value]) => `${name}=${value}`).join('; '),
      ...(method !== 'GET' ? { Origin: origin, 'X-CSRF-TOKEN': csrf } : {}),
      ...(body ? { 'Content-Type': 'application/json' } : {}),
      ...(version ? { 'If-Match': `"${version}"` } : {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
    signal: AbortSignal.timeout(5000),
  })
  for (const value of response.headers.getSetCookie()) {
    const pair = value.split(';')[0], split = pair.indexOf('=')
    cookies.set(pair.slice(0, split), pair.slice(split + 1))
  }
  if (!response.ok) throw new Error(`${method} ${path} returned ${response.status}`)
  return response.json()
}
async function refresh() { csrf = (await request('/api/auth/csrf')).token }
await request('/health/ready')
await refresh()
const email = `restart-${randomUUID()}@example.test`
const password = randomBytes(24).toString('base64url')
await request('/api/auth/register', 'POST', { email, password, displayName: 'Restart test fixture' })
await request('/api/auth/login', 'POST', { email, password })
await refresh()
const account = await request('/api/auth/me')
let workspace = await request('/api/workspaces', 'POST', { name: 'Container persistence fixture' })
workspace = await request(`/api/workspaces/${workspace.id}/tasks`, 'POST', { title: 'Survives an API restart' }, workspace.version)
execFileSync('docker', ['compose', 'restart', 'backend'], { cwd: fileURLToPath(new URL('..', import.meta.url)), stdio: 'pipe' })
let ready = false
for (let attempt = 0; attempt < 30; attempt++) {
  try { await request('/health/ready'); ready = true; break } catch { await new Promise(resolve => setTimeout(resolve, 300)) }
}
assert.ok(ready, 'Backend did not become ready after restart.')
assert.equal((await request('/api/auth/me')).id, account.id, 'The persisted session must survive restart.')
const persisted = await request(`/api/workspaces/${workspace.id}`)
assert.equal(persisted.version, workspace.version)
assert.equal(persisted.board.tasks[0].title, 'Survives an API restart')
await refresh()
await request(`/api/workspaces/${workspace.id}`, 'DELETE', undefined, persisted.version)
await request('/api/auth/logout', 'POST')
console.log('PASS: container API restart preserved the real session, workspace version, task and MongoDB records.')
