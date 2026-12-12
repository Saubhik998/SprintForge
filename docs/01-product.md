# 1. Product requirements

## Problem
Small teams need a shared place to plan work, see ownership, track a sprint and coordinate changes without refreshing pages. SprintForge lets an owner create a private workspace and invite real teammates. Each teammate logs in using their own account.

## Core release
- Register, log in, log out; show current account; enforce access on every server operation.
- Create, rename and archive owned workspaces; switch between memberships.
- Owner/Admin can invite existing or new users via a copyable single-use, expiring link. Recipient signs in with matching email and explicitly accepts.
- One Kanban board per workspace: Backlog, To Do, In Progress, Review, Done. Fixed columns initially.
- Create, edit, move, assign, prioritize and archive tasks; due dates and estimates optional. Comments have author and time.
- Plan one active sprint at a time; assign tasks to a sprint, start and complete it; retain completed sprint metrics.
- Real-time refresh of board, comments and activity for authorized members through SignalR. No fake live updates.
- Activity timeline; notification inbox of relevant assignment/comment events; mark read.
- Dashboard counts open/closed/overdue tasks, sprint progress and completion history derived from actual stored records.
- Responsive design, loading states, empty states, errors, keyboard navigation and accessible drag alternative.

## Deliberately not in MVP
Multiple boards per workspace, custom workflows, email delivery, chat, calendar sync, third-party billing, AI agents, Kubernetes and Redis. Optional attachment upload is phase 2; do not display an upload feature before implementation.

## Real demo
Register Alice and Bob manually in separate browser sessions. Alice creates a workspace called Website Launch and invites Bob. Bob accepts via the link. Alice creates three tasks and assigns one to Bob, creates a sprint and adds tasks. Bob sees changes live, moves a task to In Progress and comments. Alice sees the change. Move to Done, complete sprint and inspect calculated dashboard. Refresh both browser sessions and confirm persistence. Bob cannot open a different workspace by typing its URL. Remove Bob and verify his access ends. No pre-seeded application accounts or hardcoded data. Tests may create their own isolated fixtures.

## Completion criteria
A new user can complete that scenario using only the UI, real database and actual authentication. The app does not substitute dummy success for failures. Audit history includes who/what/when. Tests demonstrate unauthorized, concurrent and invalid requests. User can reproduce everything locally without Docker first.
