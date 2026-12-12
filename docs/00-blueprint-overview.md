# SprintForge — professional full-stack project blueprint

A real collaborative sprint and issue management application for small software teams. Build a genuinely usable product, not a CRUD demo dressed up with fake dashboard data.

**Stack:** React + TypeScript + Vite; ASP.NET Core Web API + SignalR; MongoDB; GitHub Actions; Docker (after native local tests).
**AI:** none. No Gemini, API keys, Python or ML service needed. No paid services required for local development.

This archive is a design and implementation package, not a finished runnable application. Templates become runnable when the implementation described here exists.

## Start here
1. Read docs/01-product.md and implementation/CODING-AGENT.md.
2. Follow docs/06-local-setup.md on Windows. MongoDB is already running on your system.
3. Implement authentication and workspace membership first, then the board, sprints and collaboration.
4. Run every local test in docs/07-testing.md; inspect the real two-user scenario.
5. Only then copy CI/container templates into the application and follow docs/08-deployment.md.

## Contents
- Product scope, UX, backend, security, MongoDB and API specifications.
- Architecture, real-time mutation, authentication and release flow diagrams (SVG and DOT).
- OpenAPI starter contract and MongoDB index script.
- Docker, Compose, GitHub Actions and environment templates.
- Step-by-step implementation, acceptance criteria and resume guidance.

One repository, two independently buildable services. Keep the first release small; no microservices maze, no paid cloud dependency.
