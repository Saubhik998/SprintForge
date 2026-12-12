# 8. Repository, CI/CD and deployment

## Monorepo
    SprintForge/
      .github/workflows/{frontend-ci.yml,backend-ci.yml,integration-ci.yml,deploy.yml}
      frontend/ (React app, package-lock.json, Dockerfile, nginx.conf, tests)
      backend/src/{SprintForge.Api,SprintForge.Application,SprintForge.Domain,SprintForge.Infrastructure}
      backend/tests/{SprintForge.UnitTests,SprintForge.IntegrationTests}
      backend/Dockerfile
      docs/
      SprintForge.sln or .slnx
      compose.yaml
      global.json
      .gitignore
      README.md

Separate frontend/backend folders and independent Dockerfiles and workflows, one .git directory. Excellent for a solo portfolio project; consistent cross-service changes and one PR. main protected, branches feat/auth etc, meaningful commits, PR overview/testing, require frontend/backend/integration checks. No fake commit activity. Pin SDK via global.json to installed .NET 10 patch, rollForward latestPatch; Node via .nvmrc 24. Use lockfiles and dependency update PRs. Templates are named according to target destinations; adapt project paths to final implementation. CI checks must be green on actual code.

## Order
1. Native local tests (chapter 7) and record result.
2. Copy templates/docker/frontend.Dockerfile to frontend/Dockerfile, nginx.conf to frontend/nginx.conf, backend.Dockerfile to backend/Dockerfile, service.dockerignore to frontend/.dockerignore and root .dockerignore. Backend build context root; frontend context frontend. Copy compose.yaml to root. Docker Desktop running first.
3. docker compose up --build -d
4. docker compose ps; docker compose logs --tail 100; open http://localhost:8080. Run real two-user smoke on container deployment. Local container database volume distinct from native DB. docker compose down preserves volume. Do not use down -v unless intentionally deleting test data.
5. Push repo and enable CI, wait for all checks; deploy workflow manually publishes immutable SHA-tagged frontend/backend images to GHCR only after checks pass and confirmation of local acceptance. It does not automatically deploy to a paid host.
6. Choose target. Zero-cost option for learning: run on your PC, localhost; no public URL required. For sharing use a private demo on a machine you control; for public hosting choose a host supporting .NET containers + persistent MongoDB and WebSockets with HTTPS, check current free tier and limits yourself before provisioning. No guaranteed always-on free provider. MongoDB Atlas free tier is optional subject to current availability, limits and network restrictions; no need for it locally. Do not expose MongoDB ports to public internet.
7. On a Linux host with Docker Engine and Compose, configure private registry pull if needed, use authenticated MongoDB and persistent storage or managed Mongo URI, set App__AllowedOrigin=https://your-domain, production environment, secure cookies, and trusted proxy configuration. Use HTTPS reverse proxy (Caddy example) with public domain and valid DNS, firewall only 80/443 and restricted SSH; keep frontend binding loopback and backend private. Never use development compose publicly. For a closed beta do not permit arbitrary registrations publicly: restrict access at gateway; for open release implement email verification/password reset first. Store secrets in permission-restricted server env file / secrets manager, exclude Git. Use production compose template with explicit deployment image tags. Single backend replica.
8. Run docker compose --env-file deploy.env -f compose.deploy.yaml up -d; check logs and health; repeat real account/auth/role/WebSocket smoke over HTTPS. Document deployment date, image digests, observed tests. No fake live URL.
9. Backup database with authenticated mongodump or managed backups, test restore to isolated DB, monitor health/errors/DB space. Rollback by redeploying prior known-good immutable tag and verifying DB compatibility. Additive migrations only; never run destructive migration without backup and approval.

GitHub Actions CI uses no Gemini keys and no application secrets. Production workflow only publishes; deployment is manual for safety and control. For public-facing app, set ingress limits and explicit forwarded-header trusted proxy networks, not TrustAll.

Copy production nginx.deploy.conf beside compose.deploy.yaml on host; docs assume host Caddy terminates TLS and only it can reach port 8080. Backend must configure forwarded headers for the explicit App__TrustedProxy address in deployment compose before authentication, and verify HTTPS and origin. Adjust subnet if it conflicts. Mounting this production nginx config forces HTTPS forwarding only in the TLS-only path; never expose port 8080 on a public interface. For private beta, add gateway access controls before enabling the domain. E2E config should honor E2E_BASE_URL and skip launching local servers when set; compose CI is ephemeral with fresh DB. Native E2E uses unique DB. Copy four workflows into .github/workflows.
