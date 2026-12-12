# SprintForge frontend

React, TypeScript, Vite, TanStack Query, React Router, dnd-kit, React Hook Form/Zod, and SignalR. Requires Node 24.

```powershell
npm ci
npm run dev
```

Vite runs at http://localhost:5173 and proxies `/api`, `/health`, and `/hubs` to the API at `127.0.0.1:5080`. `API_PROXY_TARGET` overrides the target. The client uses same-origin HttpOnly cookies and never stores session credentials in browser storage. Fonts are self-hosted; license notices are under `public/licenses/`.

Checks: `npm run lint`, `npm run typecheck`, `npm run test`, `npm run build`, `npm run test:e2e`. Native E2E requires a built Release backend and real local MongoDB; it starts isolated ports and cleans up its unique test database. `E2E_BASE_URL` targets existing containers instead.

See the [root README](../README.md) for complete setup and operating limits.
