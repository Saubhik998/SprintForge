export type Role = 'Owner' | 'Admin' | 'Member' | 'Viewer'
export const statuses = [
  'Backlog',
  'Todo',
  'InProgress',
  'Review',
  'Done',
] as const
export type Status = (typeof statuses)[number]
export const statusNames: Record<Status, string> = {
  Backlog: 'Backlog',
  Todo: 'To do',
  InProgress: 'In progress',
  Review: 'In review',
  Done: 'Done',
}
export type User = { id: string; email: string; displayName: string }
export type Member = {
  userId: string
  displayName: string
  role: Role
  joinedAt: string
}
export type Comment = {
  id: string
  authorId: string
  text: string
  createdAt: string
}
export type Task = {
  id: string
  key: string
  title: string
  description: string
  status: Status
  assigneeId: string | null
  priority: string
  dueAt: string | null
  estimate: number | null
  sprintId: string | null
  archived: boolean
  createdAt: string
  updatedAt: string
  comments: Comment[]
}
export type Sprint = {
  id: string
  name: string
  startAt: string
  endAt: string
  state: 'Planned' | 'Active' | 'Completed'
  completedCount: number
  totalCount: number
  completedAt: string | null
}
export type WorkspaceSummary = {
  id: string
  name: string
  role: Role
  version: number
  memberCount: number
  taskCount: number
}
export type Workspace = {
  id: string
  name: string
  role: Role
  ownerId: string
  version: number
  members: Member[]
  board: { columns: { status: Status; taskIds: string[] }[]; tasks: Task[] }
  sprints: Sprint[]
  invites: { id: string; email: string; role: Role; expiresAt: string }[]
}
export type Activity = {
  id: string
  version: number
  actorId: string
  type: string
  taskId: string | null
  summary: string
  at: string
}
export type Notification = {
  id: string
  version: number
  recipientId: string
  type: string
  taskId: string | null
  at: string
  readAt: string | null
}
export type Page<T> = { items: T[]; nextCursor: string | null }
export type Inbox = { page: Page<Notification>; unread: number }
export type Dashboard = {
  open: number
  done: number
  overdue: number
  total: number
  activeSprintName: string | null
  sprintDone: number
  sprintTotal: number
  sprintPercentage: number
  history: Sprint[]
}
export const canEdit = (role: Role) => role !== 'Viewer'
export const canManage = (role: Role) => role === 'Owner' || role === 'Admin'
export const initials = (name: string) =>
  name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((n) => n[0])
    .join('')
    .toUpperCase()
export const date = (value: string) =>
  new Date(value).toLocaleDateString(undefined, {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  })
