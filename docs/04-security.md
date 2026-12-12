# 4. Authentication, access control and privacy

## Authentication
POST register with email/displayName/password (12–128 chars). Use ASP.NET PasswordHasher<User> with current supported framework defaults, not custom crypto. Unique normalized email; login same generic response on wrong account/password. No fake accounts, plaintext passwords, JWT in localStorage or client-side-only auth. Email ownership is not verified in this MVP: do not claim verified emails; manual invite link must be exchanged privately. Before public production enable verified emails and password reset via a real mail provider, or keep closed/private beta with limited access.

Session token: generate 32 random bytes with cryptographic RNG, base64url, store SHA-256 hash with userId, expiresAt, createdAt. Cookie HttpOnly, SameSite=Lax, Path=/, Secure in HTTPS; local HTTP loopback only permits Secure=false. Absolute expiration 8h, rotate on login, revoke on logout. Authentication handler validates hash, expiresAt and user status on every request, TTL index cleanup is not authorization. Return /auth/me user DTO. No password hash in response. Cookie auth for hub; never put secrets in query params.

CSRF: ASP.NET antiforgery configured with cookie token and X-CSRF-TOKEN request header. GET /api/auth/csrf issues request token; frontend fetches on startup and again after auth changes. Validate all unsafe methods including signup/login/logout; restrict allowed origins to app origin, check Origin on WebSocket handshake. Use same-origin proxy in local and deployment; no wildcard credentials CORS. HTTPS mandatory outside loopback, HSTS production, trusted forwarded headers only. Rate limit auth and invites, request body caps, no HTML rendering of untrusted task descriptions or comments. Use security headers CSP, frame-ancestors none, nosniff, Referrer-Policy no-referrer.

## Permission matrix
| Action | Owner | Admin | Member | Viewer |
|---|---|---|---|---|
| Read workspace/board/activity | yes | yes | yes | yes |
| Create/edit/move/archive task, comment | yes | yes | yes | no |
| Manage sprint | yes | yes | no | no |
| Invite ordinary member/viewer; revoke ordinary member | yes | yes | no | no |
| Assign/change admin, rename/archive workspace | yes | no | no | no |
| Own inbox / mark read | yes | yes | yes | yes |

All role checks on server; deny by default. 404 for nonexistent or non-member workspace to minimize enumeration; 403 for insufficient role within own workspace; 401 for absent/expired auth. Admin cannot elevate itself, modify owner or admin. All mutations include role and version in atomic filter. New permission fetched on every read/write. Owner cannot leave without implementing transfer.

## Invites
Generate high-entropy random token; store hash, recipient normalized email, role, expiresAt (24h), consumed flag, inviter. Copy link via UI (token in URL fragment; client submits in body and clears fragment; don't log it). Logged-out invitee registers/logs in first, then explicitly accepts. Match signed-in email and token hash + expiration; atomic member add + invite consume in aggregate, no races creating duplicate member. Reject expired, revoked, replayed, mismatched email. Limit attempts. Manual delivery, no SMTP/key. If public use, verify emails before membership.

## Optional attachment phase
Only after MVP. Use separate Mongo GridFS or private object storage with metadata linked by aggregate CAS. Authenticate download, enforce membership, 5 MB max, allow PDF/plain text/PNG/JPEG by signature and content type, safe filename, download disposition, no executable or HTML, scan before public release. Delete orphan uploads via controlled cleanup. Never serve arbitrary paths. No upload button until end-to-end implemented.
