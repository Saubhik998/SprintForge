# Master implementation instructions for coding agent

Act as a professional full-stack software engineer. Build SprintForge from this blueprint in a single repository. Read every document and resolve contract ambiguities before coding; ask only for significant scope decisions. Do not change stack, add AI or invent paid dependencies. Use stable .NET 10, Node 24, React/TypeScript, MongoDB.Driver and SignalR. Keep architecture understandable.

Implementation sequence:
1. Scaffold independently buildable frontend and backend, root solution, pinned tools, lockfiles, validation and tests.
2. Real registration/login/logout/session and CSRF; tests against real MongoDB. No demo account, hardcoded token, fake API, fake success, or plaintext password.
3. Workspace ownership, scoped queries, member roles, secure invite and acceptance; verify access across two actual accounts.
4. Board/task CRUD, ordered drag/drop, deterministic CAS conflict, comments, activity. Dashboard and sprints. Inbox based on real events.
5. SignalR subscription and invalidation; verify two tabs and reconnection; prevent cross-workspace leakage.
6. Original responsive UI with accessible empty/error states; no hardcoded charts. Polish design.
7. Local tests and native manual scenario; fix failures instead of hiding them. Document exact commands and actual outcomes.
8. Containerize, test locally; set up CI. Publish only with permission, then deploy manually to chosen host with HTTPS and safe production config.

Rules: typed DTOs, explicit server auth and validation, clean separation, no overengineering; explain nonobvious concurrency/security choices in comments, not obvious syntax. No secrets in source. Keep API and database contract synchronized. All authorization enforced on backend; UI guards are convenience. Validate on both frontend and backend. Use genuine data. No unimplemented TODO core endpoints, dummy response, skipped critical tests or broad exception swallowing. Test fixtures clearly isolated. Avoid unnecessary packages. Never claim deployment, metrics or code coverage that has not been verified. Deliver README with setup, architecture, screenshots from real app, API docs and testing, operational limitations, and feature list accurately reflecting implementation. Optional features only after core gate.

## Resume (only after completion; replace brackets with measured facts)
SprintForge — Real-time Sprint & Project Management | React, TypeScript, ASP.NET Core, MongoDB, SignalR, Docker
- Built a collaborative project management platform with authenticated workspaces, RBAC, Kanban boards, sprint planning and real-time synchronization.
- Designed scoped REST APIs and atomic MongoDB version-controlled mutations to prevent stale concurrent updates, alongside integration/E2E tests and automated CI pipelines.
Discuss: auth vs authorization, same-origin/CSRF, single-document CAS, SignalR vs REST, persistence, tests, deployment tradeoffs and limitations. Do not fabricate numbers.
