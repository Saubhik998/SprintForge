# Implementation and operating notes

The ZIP’s eight design chapters remain in `docs/` as the original requirements. This document and the root README describe the implemented application. The static `ui-preview/` is retained as a design artifact; run `frontend/` for the real product.

## Architecture

`SprintForge.Domain` owns the bounded workspace aggregate, board ordering, roles, sprint transitions, and event records. It has no database or HTTP dependency. `SprintForge.Application` implements use cases and defines HTTP data shapes plus the `IStore` and `IEvents` boundaries. `SprintForge.Infrastructure` maps IDs and camel-case BSON fields, creates indexes, measures document size, and persists single-document compare-and-swap replacements. `SprintForge.Api` hosts REST, sessions, antiforgery, rate limiting, ProblemDetails, health probes, and the authorized SignalR hub.

HTTP identifiers use `id`. In BSON, MongoDB.Driver maps `Id` members to `_id`, including embedded task, sprint, invite, comment, activity, and notification records. Root user/session/workspace IDs are BSON ObjectIds exposed as strings; embedded IDs are opaque GUID strings. References such as column `taskIds` and member `userId` remain strings. Index definitions match these persisted fields.

The React client keeps server state in TanStack Query. Every workspace query key begins with `['workspace', workspaceId]`. Authentication changes cancel requests, remove workspace caches, and replace the observed session query. Task and sprint forms retain the version they were opened against. A stale save preserves the draft, refetches, and asks for explicit review; writes are not replayed. REST responses remain authoritative. The client subscribes to one workspace, invalidates caches for newer versions, and refetches after reconnect and focus. Transport failures appear as a non-blocking connection badge.

```mermaid
flowchart LR
  Browser[React client] -->|cookie + CSRF + If-Match| API[ASP.NET Core API]
  API --> Application[Use cases and role checks]
  Application --> Domain[Workspace aggregate rules]
  Application --> Mongo[(MongoDB: users, sessions, workspaces)]
  API -->|committed workspace ID and version| Hub[SignalR hub]
  Hub -->|opaque invalidation| Browser
```

## Atomic writes and bounds

Normal mutations read the aggregate, authorize the actor, compare the supplied version, validate a proposed change, and replace with a filter containing workspace ID, expected version, non-archived state, and the actor’s current membership and role. The version advances with board changes, activity, and inbox updates in the same MongoDB write. If the filter misses, the service checks access again before revealing a conflict. This works with standalone MongoDB; there are no transactions or silent retries.

Invite acceptance is the one operation without a client version: the service rereads and validates the hash, recipient email, expiration, unused state, and member limit on each bounded retry. Its write filter includes the version and the unconsumed invite. Tokens are returned once and sent in a URL fragment. The client clears the fragment, keeps the invitation temporarily in session storage across sign-in, and deletes it after acceptance. Sessions are HttpOnly cookies and are never stored in browser storage.

Limits include archived history: 200 tasks, 20 comments per task, 30 members, 30 live invites, 50 sprints, and an actual BSON size ceiling of 12 MiB. The oldest activity and notifications are trimmed at 500 records each. Expired/used/revoked invites are pruned on subsequent ordinary mutations. No array TTL index can remove a workspace.

Completing a sprint records immutable `completedCount` and `totalCount`. Unfinished tasks lose the sprint assignment while keeping their board status. Completed tasks can be edited later without rewriting the snapshot. Task edits replace the editable payload; omitted optional fields take defaults. Status and position changes use the dedicated move operation.

## API contract

`contracts/openapi.yaml` and `contracts/openapi.json` describe all 30 REST operations, requests, responses, limits, CSRF, ETags, and opaque pagination. Regenerate after changes:

```powershell
node contracts/generate.mjs
```

The generator uses the frontend’s locked `yaml` development dependency; run `npm ci` in `frontend/` first. A backend contract test compares documented REST method/path pairs against the actual endpoint registry and requires response schemas. Activity supports an optional `taskId` filter for the task drawer. Cursor ordering uses descending aggregate version, then descending event ID; inbox pages and unread counts include only the current account’s records.

## Security decisions

- Passwords use ASP.NET `PasswordHasher<User>`. Normalized email is uniquely indexed. No built-in account or seed data exists.
- Sessions contain a cryptographically random 32-byte token; MongoDB holds only its SHA-256 hash. Expiration is checked on every request independently of TTL cleanup. Login rotates the current browser session; logout revokes it and aborts its known hub connections.
- Unsafe API requests require ASP.NET antiforgery tokens, including registration and login. Foreign browser origins and WebSocket origins are rejected. There is no credentialed cross-origin API mode.
- Auth endpoints are rate limited by IP; failed logins also have an account limit. Invitation issue/accept operations have a separate account limit. Request bodies are limited to 64 KiB; hub messages to 4 KiB.
- Missing access returns 404; insufficient roles return 403. Author IDs and timestamps come from the server. Invite hashes, password hashes, and session records never enter response DTOs.
- Hub groups convey only `{workspaceId, version}`. Joining checks session and membership again, including after group registration. Member removal/role changes evict known connections. Any queued transport event remains opaque; fresh HTTP authorization protects all content.
- Publication failure is logged after commit without undoing persistence. A test injects a failing transport while retaining real MongoDB storage.
- Non-loopback application origins require HTTPS. Production forwarding accepts only the configured proxy address. The deployment nginx config forwards HTTPS only behind the documented TLS gateway.
- Fonts ship with the application. Task descriptions and comments render as text. nginx supplies CSP, frame protection, nosniff, and no-referrer headers.

## Deliberate release limits

Run one API replica. Membership subscriptions and login attempt counters are process-local; horizontal scaling needs shared coordination and a SignalR backplane. The aggregate bounds target small teams. Activity/inbox history is intentionally finite. Archive has no restore or deletion UI. Task keys are unique within their workspace. Invitations use private manual delivery, without email verification or password reset. Use a private/closed beta until those account recovery and email ownership features are implemented. Attachments, custom workflows, email delivery, AI, and paid services are outside this release.

The included production files are deployment configuration, not evidence of a deployment. Choose an HTTPS host, private gateway access, authenticated persistent MongoDB, backups, and a tested restore before sharing publicly. No registry images, repository remote, public host, or production credentials are created by the local build.
