# 7. Local verification and testing

Test before building images. Use isolated database per test run; assert database prefix sprintforge_test_ before dropping. Never delete dev/production data. Use real MongoDB in integration tests, WebApplicationFactory and actual HTTP auth/cookie/CSRF flows. CI Mongo service is not a mock. Unit mocks are acceptable for isolated functions, never substitute for real end-to-end tests.

## Unit
Domain: move between and within columns, indexes after removing, task unique IDs, invalid status, task archive, role matrix, one active sprint, complete sprint snapshots, leave incomplete tasks, overdue boundary/empty metrics, comment validation; version conflicts; password hash verification.

## Integration
Account creation, duplicate normalized email, wrong password generic response, secure session revocation and expiry, unsafe requests without valid CSRF rejected, unauthorized access and cross-workspace IDOR, viewer mutation denied, admin elevation denied, invite matching/expiry/replay/role, task assignment membership, invalid dates, Mongo persistence after restart, activity and inbox filtering. Race two HTTP writes with same version: exactly one success, other 409; snapshot no duplicate/lost task, matching event count. Race revoke/write: CAS prevents stale authorized write after revocation. Hub rejects unauthorized joins; two authenticated clients see committed version; revoked client cannot read; reconnect refetch. Test failure of publication doesn't undo committed persistence. Reject oversized aggregate and body. Readiness 503 if DB unavailable (isolated test).

## Frontend
Vitest/Testing Library: navigation, forms, error/loading/empty states, button permissions, query cache reset, stale mutation recovery, keyboard task movement, notification handling. Playwright: two independent browser contexts, actual register/login, invite, accept, create/move/comment simultaneously, live update without refresh, remove membership and deny access; verify reload persists; mobile viewport and keyboard navigation. Never use route interception for primary journey.

## Commands from root
    dotnet restore --locked-mode
    dotnet build --no-restore -c Release
    dotnet test --no-build -c Release
    cd frontend
    npm ci
    npm run lint
    npm run typecheck
    npm run test
    npm run build
    npm run test:e2e
    cd ..
Configure E2E commands to launch both servers against unique test DB or point to explicitly isolated servers. App should not seed fake accounts. Record command outputs, screenshots and timings from actual implementation. Local pass checklist: all above tests, service restart persistence, two-user live update, auth failures, mobile usability, no leaked secrets, fresh clone install. Do not claim test results until run. Then Docker Compose smoke and staging checks, then production.
