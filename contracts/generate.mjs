// Response contracts are explicit: persistence-only session and invite fields never enter this document.
import fs from 'node:fs'
import { fileURLToPath } from 'node:url'
import { stringify } from '../frontend/node_modules/yaml/dist/index.js'
const ref = name => ({ $ref: `#/components/schemas/${name}` })
const text = (maxLength, minLength) => ({ type: 'string', ...(maxLength ? { maxLength } : {}), ...(minLength ? { minLength } : {}) })
const integer = { type: 'integer' }, number = { type: 'number' }, boolean = { type: 'boolean' }
const instant = { type: 'string', format: 'date-time' }
const nullable = value => ({ anyOf: [value, { type: 'null' }] })
const array = items => ({ type: 'array', items })
const object = (properties, required = Object.keys(properties)) => ({ type: 'object', additionalProperties: false, properties, required })
const enumeration = values => ({ type: 'string', enum: values })
const role = enumeration(['Owner', 'Admin', 'Member', 'Viewer'])
const status = enumeration(['Backlog', 'Todo', 'InProgress', 'Review', 'Done'])
const email = { ...text(254), format: 'email' }
const taskFields = { title: text(120, 1), description: text(2000), assigneeId: nullable(text()), priority: enumeration(['Low', 'Medium', 'High', 'Urgent']), dueAt: nullable(instant), estimate: nullable({ type: 'integer', minimum: 0, maximum: 100 }), sprintId: nullable(text()) }
const schemas = {
  Register: object({ email, displayName: text(80, 1), password: { ...text(128, 12), format: 'password' } }),
  Login: object({ email, password: { ...text(128, 1), format: 'password' } }),
  User: object({ id: text(), email, displayName: text(80, 1) }),
  Csrf: object({ token: text() }),
  Logout: object({ signedOut: boolean }),
  Name: object({ name: text(80, 1) }),
  InviteRequest: object({ email, role: enumeration(['Member', 'Viewer']) }),
  AcceptInvite: object({ workspaceId: text(), token: text(200, 1) }),
  InviteResponse: object({ token: text(), workspaceId: text(), version: integer, expiresAt: instant }),
  RoleRequest: object({ role: enumeration(['Admin', 'Member', 'Viewer']) }),
  TaskRequest: object(taskFields, ['title']),
  Move: object({ toStatus: status, toIndex: { type: 'integer', minimum: 0 } }),
  CommentRequest: object({ text: text(500, 1) }),
  SprintRequest: object({ name: text(80, 1), startAt: instant, endAt: instant }),
  ReadNotifications: object({ notificationIds: { ...array(text()), minItems: 1, maxItems: 100 } }),
  Version: object({ version: integer }),
  Member: object({ userId: text(), displayName: text(), role, joinedAt: instant }),
  Invite: object({ id: text(), email, role, expiresAt: instant }),
  Comment: object({ id: text(), authorId: text(), text: text(500), createdAt: instant }),
  Task: object({ id: text(), key: text(), ...taskFields, status, archived: boolean, createdAt: instant, updatedAt: instant, comments: array(ref('Comment')) }),
  Column: object({ status, taskIds: array(text()) }),
  Board: object({ columns: array(ref('Column')), tasks: array(ref('Task')) }),
  Sprint: object({ id: text(), name: text(), startAt: instant, endAt: instant, state: enumeration(['Planned', 'Active', 'Completed']), completedAt: nullable(instant), completedCount: integer, totalCount: integer }),
  Activity: object({ id: text(), version: integer, actorId: text(), type: text(), taskId: nullable(text()), summary: text(), at: instant }),
  Notification: object({ id: text(), version: integer, recipientId: text(), type: text(), taskId: nullable(text()), at: instant, readAt: nullable(instant) }),
  WorkspaceSummary: object({ id: text(), name: text(), role, version: integer, memberCount: integer, taskCount: integer }),
  Workspace: object({ id: text(), name: text(), ownerId: text(), version: integer, role, members: array(ref('Member')), board: ref('Board'), sprints: array(ref('Sprint')), invites: array(ref('Invite')), createdAt: instant }),
  ActivityPage: object({ items: array(ref('Activity')), nextCursor: nullable(text()) }),
  NotificationPage: object({ items: array(ref('Notification')), nextCursor: nullable(text()) }),
  Inbox: object({ page: ref('NotificationPage'), unread: integer }),
  Dashboard: object({ open: integer, done: integer, overdue: integer, total: integer, activeSprintName: nullable(text()), sprintDone: integer, sprintTotal: integer, sprintPercentage: number, history: array(ref('Sprint')) }),
  Health: object({ status: text() }),
  Problem: object({ type: text(), title: text(), status: integer, detail: text(), code: text(), traceId: text() }),
}
const paths = {}
function endpoint(method, path, summary, response, request, options = {}) {
  const parameters = [...path.matchAll(/\{(\w+)\}/g)].map(m => ({ name: m[1], in: 'path', required: true, schema: text() }))
  const unsafe = method !== 'get'
  if (unsafe) parameters.push({ name: 'X-CSRF-TOKEN', in: 'header', required: true, schema: text() })
  if (options.cas) parameters.push({ name: 'If-Match', in: 'header', required: true, schema: text(), example: '"4"', description: 'Quoted current aggregate version. Conflicts are never automatically replayed.' })
  if (options.page) parameters.push({ name: 'cursor', in: 'query', schema: text(), description: 'Opaque nextCursor from the previous page.' }, { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 100, default: 25 } })
  const responses = { [options.created ? '201' : '200']: { description: 'Success', ...(options.version ? { headers: { ETag: { schema: text(), description: 'Quoted aggregate version' } } } : {}), content: { 'application/json': { schema: typeof response === 'string' ? ref(response) : response } } } }
  for (const code of [400, 401, 403, 404, 409, 413, 422, 428, 429, 500]) responses[code] = { description: { 400: 'Malformed request or invalid CSRF token', 401: 'No valid session', 403: 'Insufficient role or disallowed origin', 404: 'Not found or not a member', 409: 'Stale version or duplicate email', 413: 'Request exceeds 64 KiB', 422: 'Domain validation or aggregate capacity limit', 428: 'If-Match missing', 429: 'Rate limited', 500: 'Unexpected failure; traceId for support' }[code], content: { 'application/problem+json': { schema: ref('Problem') } } }
  if (path === '/health/ready') responses['503'] = { description: 'Database unavailable; empty response body' }
  paths[path] ??= {}
  paths[path][method] = { summary, operationId: `${method}_${path.replace(/[^a-zA-Z0-9]+/g, '_')}`, security: options.public ? [] : [{ sessionCookie: [] }], ...(parameters.length ? { parameters } : {}), ...(request ? { requestBody: { required: true, content: { 'application/json': { schema: ref(request) } } } } : {}), responses }
}
endpoint('get', '/api/auth/csrf', 'Issue a CSRF request token', 'Csrf', null, { public: true })
endpoint('post', '/api/auth/register', 'Register; sign in separately', 'User', 'Register', { public: true, created: true })
endpoint('post', '/api/auth/login', 'Issue an eight-hour HttpOnly session cookie', 'User', 'Login', { public: true })
endpoint('post', '/api/auth/logout', 'Revoke session and connected hubs', 'Logout')
endpoint('get', '/api/auth/me', 'Read current account', 'User')
endpoint('get', '/api/workspaces', 'List only current memberships', array(ref('WorkspaceSummary')))
endpoint('post', '/api/workspaces', 'Create an empty workspace with owner membership', 'Workspace', 'Name', { created: true, version: true })
const base = '/api/workspaces/{id}'
endpoint('get', base, 'Read a sanitized workspace; invites only for managers', 'Workspace', null, { version: true })
endpoint('patch', base, 'Rename owned workspace', 'Workspace', 'Name', { cas: true, version: true })
endpoint('delete', base, 'Archive owned workspace', 'Version', null, { cas: true, version: true })
endpoint('post', `${base}/invites`, 'Create a single-use invitation; return token once', 'InviteResponse', 'InviteRequest', { cas: true, version: true })
endpoint('delete', `${base}/invites/{inviteId}`, 'Revoke an invitation', 'Workspace', null, { cas: true, version: true })
endpoint('post', '/api/invites/accept', 'Accept an invitation with matching signed-in email', 'Workspace', 'AcceptInvite', { version: true })
endpoint('patch', `${base}/members/{userId}`, 'Owner changes a non-owner role', 'Workspace', 'RoleRequest', { cas: true, version: true })
endpoint('delete', `${base}/members/{userId}`, 'Remove a member and clear active assignments', 'Workspace', null, { cas: true, version: true })
endpoint('post', `${base}/tasks`, 'Create a task in Backlog', 'Workspace', 'TaskRequest', { cas: true, version: true })
endpoint('patch', `${base}/tasks/{taskId}`, 'Replace editable fields; omitted optional fields use defaults; status is separate', 'Workspace', 'TaskRequest', { cas: true, version: true })
endpoint('delete', `${base}/tasks/{taskId}`, 'Archive a task permanently', 'Workspace', null, { cas: true, version: true })
endpoint('post', `${base}/tasks/{taskId}/move`, 'Move using target index after removal', 'Workspace', 'Move', { cas: true, version: true })
endpoint('post', `${base}/tasks/{taskId}/comments`, 'Comment with authenticated author and server time', 'Workspace', 'CommentRequest', { cas: true, version: true })
endpoint('post', `${base}/sprints`, 'Plan a sprint', 'Workspace', 'SprintRequest', { cas: true, version: true })
endpoint('patch', `${base}/sprints/{sprintId}`, 'Edit a planned sprint', 'Workspace', 'SprintRequest', { cas: true, version: true })
endpoint('post', `${base}/sprints/{sprintId}/start`, 'Start the only active sprint', 'Workspace', null, { cas: true, version: true })
endpoint('post', `${base}/sprints/{sprintId}/complete`, 'Snapshot counts and clear incomplete assignments; retain statuses', 'Workspace', null, { cas: true, version: true })
endpoint('get', `${base}/activity`, 'Page events by version and event ID', 'ActivityPage', null, { page: true })
paths[`${base}/activity`].get.parameters.push({ name: 'taskId', in: 'query', schema: text(), description: 'Optional task ID to narrow the timeline.' })
endpoint('get', `${base}/notifications`, 'Page only current user’s inbox; unread count includes all retained records', 'Inbox', null, { page: true })
endpoint('post', `${base}/notifications/read`, 'Mark only actor’s specified notifications read', 'Workspace', 'ReadNotifications', { cas: true, version: true })
endpoint('get', `${base}/dashboard`, 'Calculate live metrics and return immutable sprint snapshots', 'Dashboard', null, { version: true })
endpoint('get', '/health/live', 'Process liveness', 'Health', null, { public: true })
endpoint('get', '/health/ready', 'Database readiness with short timeout', 'Health', null, { public: true })
const spec = { openapi: '3.1.0', info: { title: 'SprintForge API', version: '1.0.0', description: 'One process, one bounded aggregate per workspace. Same-origin cookie authentication and CSRF. Generated by contracts/generate.mjs; implementation notes in docs/09-implementation.md.' }, paths, components: { securitySchemes: { sessionCookie: { type: 'apiKey', in: 'cookie', name: 'sf_session' } }, schemas } }
const dir = fileURLToPath(new URL('.', import.meta.url))
fs.writeFileSync(`${dir}/openapi.json`, `${JSON.stringify(spec, null, 2)}\n`)
fs.writeFileSync(`${dir}/openapi.yaml`, stringify(spec, { aliasDuplicateObjects: false }))
console.log(`Generated ${Object.values(paths).reduce((n, p) => n + Object.keys(p).length, 0)} operations and ${Object.keys(schemas).length} schemas.`)
