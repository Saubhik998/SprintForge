# 6. Windows native local setup — before Docker

Your previously reported tools: MongoDB 8.0.4 running as Windows service, .NET SDK 8 and 9, Node 26.13.1, npm, Git, Python 3.12/3.13. Docker CLI exists but engine was unavailable. Use supported stable .NET 10 LTS SDK and Node 24 LTS for consistent local/CI builds. Install these side-by-side if necessary; no Python needed. Verify official downloads: https://dotnet.microsoft.com/download ; https://nodejs.org/en/download ; https://www.mongodb.com/try/download/shell ; https://docs.docker.com/desktop/ . MongoDB Compass and VS Code optional. mongosh is separate from mongod; install MongoDB Shell if missing. No Gemini key, cloud account or npm paid package.

PowerShell checks:
    dotnet --list-sdks
    node --version
    npm --version
    git --version
    Get-Service MongoDB
    mongosh "mongodb://127.0.0.1:27017/admin" --eval "db.runCommand({ping:1})"
If service stopped, run Start-Service MongoDB in elevated PowerShell. Native MongoDB should bind loopback; do not expose unauthenticated MongoDB. Do not stop running Mongo if using native mode. Use nvm-windows or Node installer to select Node 24; verify path in fresh terminal.

## Initialize application (coding agent implements referenced files)
    mkdir SprintForge
    cd SprintForge
    git init
    dotnet new sln -n SprintForge
    dotnet new webapi -n SprintForge.Api -o backend/src/SprintForge.Api -f net10.0
    dotnet new classlib -n SprintForge.Domain -o backend/src/SprintForge.Domain -f net10.0
    dotnet new classlib -n SprintForge.Application -o backend/src/SprintForge.Application -f net10.0
    dotnet new classlib -n SprintForge.Infrastructure -o backend/src/SprintForge.Infrastructure -f net10.0
    dotnet new xunit -n SprintForge.UnitTests -o backend/tests/SprintForge.UnitTests -f net10.0
    dotnet new xunit -n SprintForge.IntegrationTests -o backend/tests/SprintForge.IntegrationTests -f net10.0
    npm create vite@latest frontend -- --template react-ts
Add all projects to solution (dotnet sln add paths). Api references Application and Infrastructure; Infrastructure references Application and Domain; Application references Domain; tests reference projects under test. Add MongoDB.Driver to Infrastructure, Microsoft.AspNetCore.Mvc.Testing to IntegrationTests (matching framework major), optional FluentValidation and test coverage collector. SignalR server included in ASP.NET Core shared framework; no redundant legacy server packages. Use built-in antiforgery, rate limiting, authentication middleware and PasswordHasher. Pin stable compatible NuGet versions, commit packages.lock.json with RestorePackagesWithLockFile true; restore --locked-mode in CI.

    cd frontend
    npm install
    npm install react-router-dom @tanstack/react-query @dnd-kit/core @dnd-kit/sortable @dnd-kit/utilities react-hook-form zod @hookform/resolvers lucide-react @microsoft/signalr
    npm install -D vitest jsdom @testing-library/react @testing-library/jest-dom @testing-library/user-event @playwright/test
    npx playwright install chromium
    cd ..
Commit package-lock.json; npm ci subsequently. Add lint, typecheck, test (Vitest run), test:e2e and build scripts. Vite proxy /api, /health and /hubs to http://127.0.0.1:5080, ws:true for hub; Vite port 5173 strictPort. Browser origin http://localhost:5173. Local API loopback only.

## Run native (after implementation)
Terminal 1:
    $env:ASPNETCORE_ENVIRONMENT="Development"
    $env:Mongo__ConnectionString="mongodb://127.0.0.1:27017"
    $env:Mongo__Database="sprintforge_dev"
    $env:App__AllowedOrigin="http://localhost:5173"
    dotnet run --project backend/src/SprintForge.Api --no-launch-profile --urls http://127.0.0.1:5080

Terminal 2:
    cd frontend
    npm ci
    npm run dev -- --host localhost --port 5173 --strictPort

Visit http://localhost:5173. Check http://127.0.0.1:5080/health/ready via Invoke-RestMethod. Register real account; open private window for second account. Never set production cookie insecure. Use dotnet user-secrets for nonlocal secrets, not checked-in config. App should create indexes on startup; contracts script is optional manual equivalent.

If unable to connect: check Mongo ping, ports (Get-NetTCPConnection -LocalPort 5080,5173), env database name, frontend proxy. If hub fails check Origin, cookies, negotiate endpoint and proxy ws setting. If auth fails after login verify fresh antiforgery token and same origin. Do not switch to fake login.

Docker later: start Docker Desktop, wait for engine, docker info, docker run --rm hello-world; if desktop-linux pipe missing, restart Desktop, check WSL status (wsl --status) and Linux container mode. Do not block native development on this.
