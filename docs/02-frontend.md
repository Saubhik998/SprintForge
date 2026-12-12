# 2. Frontend and design

## Visual direction
An original calm, professional project management interface. Desktop-first but mobile usable. Light slate canvas (#F5F7FB), white surfaces, charcoal text (#172033), indigo primary (#5147D9), teal success (#087F68), amber warning (#A85A00), red error (#B42318). Use semantic variables; verify text contrast. Optional dark mode after MVP. Use Inter or system sans; 14–16px body, 24–28px page headings, 8px grid, 10px radius, restrained shadows. Avoid excessive gradients, stock art and animations.

## Screens
- Auth: centered registration/sign-in card; labels, password visibility toggle, validation; no demo login.
- Workspace picker: cards with real membership and role; primary Create workspace; useful empty state.
- App shell: 240px sidebar with workspace switcher, Overview, Board, Sprints, Activity, Members; top bar with breadcrumbs, notifications, profile. Sidebar collapses on mobile.
- Overview: actual open/overdue/completed cards, progress bar (done/total), simple sprint timeline and recent activity; zero-task state explains how to start.
- Board: title, sprint filter, assignee/priority search, Add task; five columns with counts, scroll horizontally on narrow screens. Cards show task key, title, assignee initials, priority and estimate. No fake avatar photos. Use drag handle and keyboard accessible Move to menu. Keep state unchanged until server confirms or rollback optimistic action on error.
- Task drawer: title, description, status, assignee, due date, estimate, activity, comments; Save and Archive confirmation.
- Sprints: planning form with name/date range; sprint detail shows actual tasks and progress; completion dialog states remaining tasks will return to backlog (clear sprint assignment, keep status).
- Members: roles, invite link copy, pending invite expiration, revoke; controls based on server permissions, not security boundary.
- Notifications: unread derived from actual inbox records; mark all read.
- Activity: latest recorded events ordered by aggregate event sequence.

## Libraries
React, TypeScript strict, Vite, React Router, TanStack Query, @dnd-kit/core and sortable (or equivalent stable package), React Hook Form, Zod, lucide-react, Tailwind CSS (optional, use consistent approach), @microsoft/signalr, Vitest, @testing-library/react, @testing-library/user-event, Playwright. No need for Redux; server state in query cache, local UI state in React.

## Components and data flow
src/app (router/providers), features/auth, workspaces, board, sprints, members, activity, notifications; shared/ui, shared/api, shared/realtime, shared/types. Separate React views from API hooks. Central fetch wrapper with credentials, JSON decoding, CSRF header and ProblemDetails; distinguish 401/403/409/429/5xx. Never store session credentials in localStorage. Query keys include workspace ID. Clear cache on logout and account change. Load session via GET /api/auth/me. Route guards improve UX but backend remains authority.

SignalR subscription only for selected workspace; unregister event callbacks and leave on route change. Invalidate scoped query on newer workspace version, debounce rapid notifications, refetch on reconnect and when tab regains focus. Show non-blocking connection badge; HTTP remains authoritative. Do not automatically replay failed mutations. Handle version conflict with refetch and explicit user retry.

## Accessibility & usability
Semantic labels, focus trap in drawer, Escape closure, keyboard drag/move, visible focus, reduced motion, readable contrast, live status announcement, error messages beside fields. Do not represent priority solely with color. Each data screen has real loaded, empty, error, and loading states. Check 360px, 768px, 1440px widths.

Open ui-preview/index.html in any browser for a static empty board design reference. It intentionally has no working actions or fabricated metrics, and is not the application.
