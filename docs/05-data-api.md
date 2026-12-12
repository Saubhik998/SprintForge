# 5. Data and HTTP API

Database sprintforge_dev (test uses unique sprintforge_test_<run id>, production separate). MongoDB driver, no ORM or PostgreSQL.

## Collections
users: _id:ObjectId, emailNormalized, displayName, passwordHash, status, createdAt. Unique emailNormalized.
sessions: _id:ObjectId, tokenHash, userId, createdAt, expiresAt (BSON Date). Unique tokenHash, TTL on expiresAt (0 seconds); userId index.
workspaces: _id:ObjectId, name, ownerId, archived, version (Int64 starting 1), createdAt, updatedAt, nextTaskNumber, members[{userId,role,joinedAt}], invites[{id,tokenHash,emailNormalized,role,expiresAt,consumedAt,revokedAt}], board {columns:[{status,taskIds:[] }], tasks:[{id,key,title,description,status,assigneeId,priority,dueAt,estimate,sprintId,archived,createdAt,updatedAt,comments:[{id,authorId,text,createdAt}]}]}, sprints[{id,name,startAt,endAt,state,completedAt,completedCount,totalCount}], activity[{id,version,actorId,type,taskId,summary,at}], notifications[{id,recipientId,type,taskId,at,readAt}].
Index members.userId and archived, no array TTL on invites (would delete entire aggregate). Prune expired invites inside normal mutations. Board order stored once in column task ID arrays; validate archived tasks not in arrays, active task exactly once, status matches. Task description max 2000, comment max 500, title max 120, member display name max 80, workspace name max 80. Date fields UTC BSON dates. Never return invite hashes, normalized invite emails to ordinary members, password or session data; map explicitly to DTOs. Inbox returns only actor's notifications. Activity summary sanitized and bounded. Index script in contracts.

## API contract overview (all JSON, prefix /api)
| Method | Path | Meaning |
|---|---|---|
| GET | /auth/csrf | request token |
| POST | /auth/register | create account (then login) |
| POST | /auth/login | issue session cookie |
| POST | /auth/logout | revoke session |
| GET | /auth/me | current user |
| GET/POST | /workspaces | list/create |
| GET/PATCH/DELETE | /workspaces/{id} | snapshot/rename/archive |
| POST | /workspaces/{id}/invites | issue token, return once |
| DELETE | /workspaces/{id}/invites/{inviteId} | revoke |
| POST | /invites/accept | accept token + workspace ID |
| PATCH/DELETE | /workspaces/{id}/members/{userId} | role/remove |
| POST | /workspaces/{id}/tasks | create |
| PATCH/DELETE | /workspaces/{id}/tasks/{taskId} | edit/archive |
| POST | /workspaces/{id}/tasks/{taskId}/move | reorder/move |
| POST | /workspaces/{id}/tasks/{taskId}/comments | comment |
| POST | /workspaces/{id}/sprints | create planned |
| PATCH | /workspaces/{id}/sprints/{sprintId} | update planned |
| POST | /workspaces/{id}/sprints/{sprintId}/start | start |
| POST | /workspaces/{id}/sprints/{sprintId}/complete | complete |
| GET | /workspaces/{id}/activity | event page |
| GET | /workspaces/{id}/notifications | actor inbox |
| POST | /workspaces/{id}/notifications/read | mark actor's IDs read |
| GET | /workspaces/{id}/dashboard | derived counts |
| GET | /health/live, /health/ready | probes (not /api) |

Use If-Match: "version" on all aggregate mutation requests except create and accept (accept internally reads and CAS retries only on version conflict after revalidating token). Missing header 428. Respond 200/201 with sanitized resource and version; ETag: "version". DELETE may return 200 version; use soft archive. 400 malformed, 401 unauthenticated, 403 insufficient role, 404 inaccessible, 409 stale version or duplicate email, 422 invalid domain state/limits, 429 throttled.

Move request: {"toStatus":"InProgress","toIndex":0}; use target column index after removing moved task. Server reads current task and correct source, rejects out-of-range or invalid status. Task edit does not change status; separate move endpoint. Dashboard formulas: open = nonarchived status != Done, overdue = open and dueAt < now, done = nonarchived Done; active sprint percentage = 100 * done/total (0 if total=0). Completed snapshots immutable.

Pagination for activity/notifications uses opaque cursor from ordered event ID/version, default 25 max 100. No unrestricted collection dump. OpenAPI starter captures critical routes; extend to all table routes with exact DTOs and generated contract tests as implementation proceeds.
