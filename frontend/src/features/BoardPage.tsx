import { useEffect, useRef, useState, type FormEvent } from 'react'
import { useQuery } from '@tanstack/react-query'
import { useSearchParams } from 'react-router-dom'
import {
  DndContext,
  PointerSensor,
  useDraggable,
  useDroppable,
  useSensor,
  useSensors,
  type DragEndEvent,
} from '@dnd-kit/core'
import {
  ArrowDown,
  ArrowUp,
  CalendarDays,
  Check,
  ChevronRight,
  Circle,
  GripVertical,
  MessageSquare,
  Plus,
  Search,
  SlidersHorizontal,
} from 'lucide-react'
import { useAccount, useWorkspace } from '../shared/context'
import { api, ApiError } from '../shared/api'
import {
  canEdit,
  date,
  initials,
  statuses,
  statusNames,
  type Activity,
  type Page,
  type Status,
  type Task,
  type Workspace,
} from '../shared/types'
import { Confirm, Empty, ErrorMessage, Modal } from '../shared/ui'

export function BoardPage() {
  const { w, busy, change } = useWorkspace()
  const [query, setQuery] = useState(''),
    [sprint, setSprint] = useState(''),
    [assignee, setAssignee] = useState(''),
    [priority, setPriority] = useState(''),
    [creating, setCreating] = useState(false)
  const [params, setParams] = useSearchParams()
  const searchRef = useRef<HTMLInputElement>(null)
  useEffect(() => {
    const shortcut = (event: KeyboardEvent) => {
      if (
        event.key === '/' &&
        !(
          event.target instanceof HTMLElement &&
          (event.target.matches('input,textarea,select') ||
            event.target.isContentEditable)
        )
      ) {
        event.preventDefault()
        searchRef.current?.focus()
      }
    }
    window.addEventListener('keydown', shortcut)
    return () => window.removeEventListener('keydown', shortcut)
  }, [])
  const task = w.board.tasks.find(
    (t) => t.id === params.get('task') && !t.archived,
  )
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
  )
  const filtered = w.board.tasks.filter(
    (t) =>
      !t.archived &&
      (!query ||
        `${t.title} ${t.key}`.toLowerCase().includes(query.toLowerCase())) &&
      (!sprint || t.sprintId === sprint) &&
      (!assignee ||
        (assignee === 'unassigned'
          ? !t.assigneeId
          : t.assigneeId === assignee)) &&
      (!priority || t.priority === priority),
  )
  const hasFilter = !!(query || sprint || assignee || priority),
    editable = canEdit(w.role)
  async function move(event: DragEndEvent) {
    if (!event.over || busy || hasFilter) return
    const target = w.board.tasks.find((t) => t.id === event.over!.id)
    const column = w.board.columns.find(
      (c) => c.status === event.over!.id || c.status === target?.status,
    )
    if (!column || event.active.id === event.over.id) return
    const remaining = column.taskIds.filter((id) => id !== event.active.id)
    const index = target ? remaining.indexOf(target.id) : remaining.length
    await change(`/tasks/${event.active.id}/move`, 'POST', {
      toStatus: column.status,
      toIndex: Math.max(0, index),
    }).catch(() => {})
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">A CLEAR VIEW OF WHAT’S NEXT</span>
          <h1>
            Project board<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            From the first idea to the finishing touch. Keep work moving.
          </p>
        </div>
        {editable && (
          <button className="button" onClick={() => setCreating(true)}>
            <Plus size={18} />
            New task
          </button>
        )}
      </div>
      <div className="board-toolbar">
        <div className="search-input">
          <Search size={17} />
          <input
            ref={searchRef}
            aria-label="Search tasks"
            placeholder="Search tasks…"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
          />
          <kbd>/</kbd>
        </div>
        <div className="board-filters">
          <SlidersHorizontal size={16} />
          <select
            aria-label="Filter by sprint"
            value={sprint}
            onChange={(e) => setSprint(e.target.value)}
          >
            <option value="">All sprints</option>
            {w.sprints.map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by assignee"
            value={assignee}
            onChange={(e) => setAssignee(e.target.value)}
          >
            <option value="">All assignees</option>
            <option value="unassigned">Unassigned</option>
            {w.members.map((m) => (
              <option key={m.userId} value={m.userId}>
                {m.displayName}
              </option>
            ))}
          </select>
          <select
            aria-label="Filter by priority"
            value={priority}
            onChange={(e) => setPriority(e.target.value)}
          >
            <option value="">All priorities</option>
            {['Low', 'Medium', 'High', 'Urgent'].map((p) => (
              <option key={p}>{p}</option>
            ))}
          </select>
          {hasFilter && (
            <button
              className="text-button"
              onClick={() => {
                setQuery('')
                setSprint('')
                setAssignee('')
                setPriority('')
              }}
            >
              Clear
            </button>
          )}
        </div>
      </div>
      <div className="board-meta">
        <span>
          <span className="tiny-dot" />
          {filtered.length} {filtered.length === 1 ? 'task' : 'tasks'} in view
        </span>
        <div className="avatar-stack">
          {w.members.slice(0, 4).map((m) => (
            <span key={m.userId} className="avatar small" title={m.displayName}>
              {initials(m.displayName)}
            </span>
          ))}
          <span className="member-count">
            {w.members.length} {w.members.length === 1 ? 'member' : 'members'}
          </span>
        </div>
      </div>
      <DndContext sensors={sensors} onDragEnd={(e) => void move(e)}>
        <section className="board" aria-label="Kanban board">
          {w.board.columns.map((column) => (
            <BoardColumn
              key={column.status}
              status={column.status}
              count={
                column.taskIds.filter((id) => filtered.some((t) => t.id === id))
                  .length
              }
              onAdd={
                editable && column.status === 'Backlog'
                  ? () => setCreating(true)
                  : undefined
              }
            >
              {column.taskIds
                .map((id) => filtered.find((t) => t.id === id))
                .filter((t): t is Task => !!t)
                .map((t) => (
                  <TaskCard
                    key={t.id}
                    task={t}
                    drag={editable && !busy && !hasFilter}
                    onOpen={() => setParams({ task: t.id })}
                  />
                ))}
            </BoardColumn>
          ))}
        </section>
      </DndContext>
      {!w.board.tasks.some((t) => !t.archived) && (
        <div className="board-start">
          <span className="section-icon">
            <FolderIcon />
          </span>
          <div>
            <strong>Every great sprint starts with one task.</strong>
            <p className="muted">
              {editable
                ? 'Add your first idea to the backlog, then build momentum together.'
                : 'Your team’s tasks will appear here as work gets planned.'}
            </p>
          </div>
          {editable && (
            <button className="text-button" onClick={() => setCreating(true)}>
              Create your first task
              <ChevronRight size={16} />
            </button>
          )}
        </div>
      )}
      <p className="board-tip">
        <GripVertical size={14} />
        {hasFilter
          ? 'Clear filters to drag tasks. Open a task to move it with the status menu.'
          : 'Drag the grip to move a task, or open a card and choose its status.'}
      </p>
      {creating && <TaskDrawer key="new" onClose={() => setCreating(false)} />}
      {task && (
        <TaskDrawer key={task.id} task={task} onClose={() => setParams({})} />
      )}
      {params.has('task') && !task && (
        <Modal title="Task unavailable" onClose={() => setParams({})}>
          <Empty title="This task is no longer on the board.">
            <p>It may have been archived by a teammate.</p>
          </Empty>
        </Modal>
      )}
    </>
  )
}
function FolderIcon() {
  return <Circle size={21} />
}
function BoardColumn({
  status,
  count,
  children,
  onAdd,
}: {
  status: Status
  count: number
  children: React.ReactNode
  onAdd?: () => void
}) {
  const { setNodeRef, isOver } = useDroppable({ id: status })
  return (
    <div
      ref={setNodeRef}
      className={`board-column ${isOver ? 'drop-over' : ''}`}
      data-status={status}
    >
      <div className="column-heading">
        <span className={`status-dot status-${status}`} />
        <h2>{statusNames[status]}</h2>
        <span className="count">{count}</span>
        {onAdd && (
          <button
            className="icon-button"
            onClick={onAdd}
            aria-label={`Add task from ${statusNames[status]}`}
          >
            <Plus size={16} />
          </button>
        )}
      </div>
      <div className="column-body">
        {children}
        {count === 0 && (
          <div className="column-empty">
            <span className="empty-column-mark">
              {status === 'Done' ? <Check size={19} /> : <Plus size={18} />}
            </span>
            <span>
              {status === 'Done'
                ? 'The finish line is waiting'
                : 'A little room for what’s next'}
            </span>
            {onAdd && status === 'Backlog' && (
              <button className="text-button" onClick={onAdd}>
                Add a task
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
function TaskCard({
  task,
  drag,
  onOpen,
}: {
  task: Task
  drag: boolean
  onOpen: () => void
}) {
  const { w } = useWorkspace()
  const { attributes, listeners, setNodeRef, transform, isDragging } =
    useDraggable({ id: task.id, disabled: !drag })
  const { setNodeRef: dropRef } = useDroppable({ id: task.id })
  const person = w.members.find((m) => m.userId === task.assigneeId)
  const [now] = useState(() => Date.now())
  return (
    <article
      ref={(node) => {
        setNodeRef(node)
        dropRef(node)
      }}
      className={`task-card ${isDragging ? 'dragging' : ''}`}
      style={
        transform
          ? { transform: `translate3d(${transform.x}px,${transform.y}px,0)` }
          : undefined
      }
    >
      <div className="task-card-top">
        <span className="task-key">{task.key}</span>
        <button
          className="drag-handle"
          {...attributes}
          {...listeners}
          aria-label={`Drag ${task.key}`}
          disabled={!drag}
        >
          <GripVertical size={16} />
        </button>
      </div>
      <button className="task-title" onClick={onOpen}>
        {task.title}
      </button>
      <span className={`priority priority-${task.priority}`}>
        {task.priority === 'High' || task.priority === 'Urgent' ? (
          <ArrowUp size={12} />
        ) : (
          <ArrowDown size={12} />
        )}
        {task.priority}
      </span>
      <div className="task-card-bottom">
        <div className="task-details">
          {task.estimate != null && (
            <span className="estimate" title="Story points">
              {task.estimate}
            </span>
          )}
          {task.comments.length > 0 && (
            <span>
              <MessageSquare size={13} />
              {task.comments.length}
            </span>
          )}
          {task.dueAt && (
            <span
              className={
                new Date(task.dueAt).getTime() < now && task.status !== 'Done'
                  ? 'overdue'
                  : ''
              }
              title={`Due ${date(task.dueAt)}`}
            >
              <CalendarDays size={13} />
              {new Date(task.dueAt).toLocaleDateString(undefined, {
                month: 'short',
                day: 'numeric',
              })}
            </span>
          )}
        </div>
        {person ? (
          <span className="avatar tiny" title={person.displayName}>
            {initials(person.displayName)}
          </span>
        ) : (
          <span className="unassigned-avatar" title="Unassigned">
            –
          </span>
        )}
      </div>
    </article>
  )
}
type TaskDraft = {
  title: string
  description: string
  assigneeId: string
  priority: string
  dueAt: string
  estimate: string
  sprintId: string
}
function TaskActivity({ taskId }: { taskId: string }) {
  const { w } = useWorkspace()
  const activity = useQuery({
    queryKey: ['workspace', w.id, 'task-activity', taskId],
    queryFn: () =>
      api<Page<Activity>>(
        `/workspaces/${w.id}/activity?taskId=${encodeURIComponent(taskId)}&limit=10`,
      ),
  })
  return (
    <section className="comments-section">
      <h3>Recent updates</h3>
      <ErrorMessage error={activity.error} />
      {activity.isPending ? (
        <p className="muted small-text">Loading updates…</p>
      ) : (
        <ol className="activity-list">
          {activity.data?.items.map((a) => (
            <li key={a.id}>
              <div>
                <p>
                  <strong>
                    {w.members.find((m) => m.userId === a.actorId)
                      ?.displayName ?? 'Former member'}
                  </strong>
                  <span>{a.summary}</span>
                </p>
                <time className="activity-time">
                  {new Date(a.at).toLocaleString()}
                </time>
              </div>
            </li>
          ))}
        </ol>
      )}
    </section>
  )
}
const draftFor = (task?: Task): TaskDraft => ({
  title: task?.title ?? '',
  description: task?.description ?? '',
  assigneeId: task?.assigneeId ?? '',
  priority: task?.priority ?? 'Medium',
  dueAt: task?.dueAt?.slice(0, 10) ?? '',
  estimate: task?.estimate?.toString() ?? '',
  sprintId: task?.sprintId ?? '',
})
function TaskDrawer({ task, onClose }: { task?: Task; onClose: () => void }) {
  const { w, busy, change } = useWorkspace(),
    user = useAccount()
  const [draft, setDraft] = useState(() => draftFor(task)),
    [version, setVersion] = useState(w.version),
    [error, setError] = useState<unknown>(),
    [archive, setArchive] = useState(false),
    [comment, setComment] = useState(''),
    [commentError, setCommentError] = useState<unknown>()
  const editable = canEdit(w.role)
  const field = (key: keyof TaskDraft) => ({
    value: draft[key],
    onChange: (
      e: React.ChangeEvent<
        HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement
      >,
    ) => setDraft({ ...draft, [key]: e.target.value }),
  })
  async function save(e: FormEvent) {
    e.preventDefault()
    setError(null)
    try {
      await change(
        task ? `/tasks/${task.id}` : '/tasks',
        task ? 'PATCH' : 'POST',
        {
          ...draft,
          assigneeId: draft.assigneeId || null,
          sprintId: draft.sprintId || null,
          dueAt: draft.dueAt ? `${draft.dueAt}T00:00:00Z` : null,
          estimate: draft.estimate === '' ? null : Number(draft.estimate),
        },
        version,
      )
      onClose()
    } catch (err) {
      setError(err)
    }
  }
  return (
    <Modal
      title={task ? `${task.key} · Task details` : 'Create a task'}
      onClose={onClose}
      wide
    >
      <form className="task-form form-stack" onSubmit={save}>
        <ErrorMessage error={error} />
        {error instanceof ApiError && error.status === 409 && (
          <button
            type="button"
            className="button secondary"
            onClick={() => {
              setDraft(draftFor(task))
              setVersion(w.version)
              setError(null)
            }}
          >
            Reload latest task and review
          </button>
        )}
        <label>
          Title
          <input
            autoFocus
            required
            maxLength={120}
            placeholder="What needs to get done?"
            {...field('title')}
            disabled={!editable}
          />
        </label>
        <label>
          Description
          <textarea
            rows={4}
            maxLength={2000}
            placeholder="Add context, a clear outcome, or a few helpful details…"
            {...field('description')}
            disabled={!editable}
          />
        </label>
        <div className="form-grid">
          <label>
            Assignee
            <select
              aria-label="Assignee"
              {...field('assigneeId')}
              disabled={!editable}
            >
              <option value="">Unassigned</option>
              {w.members.map((m) => (
                <option key={m.userId} value={m.userId}>
                  {m.displayName}
                </option>
              ))}
            </select>
          </label>
          <label>
            Priority
            <select
              aria-label="Priority"
              {...field('priority')}
              disabled={!editable}
            >
              {['Low', 'Medium', 'High', 'Urgent'].map((p) => (
                <option key={p}>{p}</option>
              ))}
            </select>
          </label>
          <label>
            Due date
            <input type="date" {...field('dueAt')} disabled={!editable} />
          </label>
          <label>
            Estimate (points)
            <input
              type="number"
              min={0}
              max={100}
              {...field('estimate')}
              placeholder="No estimate"
              disabled={!editable}
            />
          </label>
          <label className="full-width">
            Sprint
            <select
              aria-label="Sprint"
              {...field('sprintId')}
              disabled={!editable}
            >
              <option value="">No sprint · Backlog</option>
              {w.sprints
                .filter(
                  (s) => s.state !== 'Completed' || s.id === draft.sprintId,
                )
                .map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name} · {s.state}
                  </option>
                ))}
            </select>
          </label>
        </div>
        <div className="modal-actions">
          {task && editable && (
            <button
              type="button"
              className="text-button destructive"
              onClick={() => setArchive(true)}
            >
              Archive task
            </button>
          )}
          <button type="button" className="button secondary" onClick={onClose}>
            Close
          </button>
          {editable && (
            <button className="button" disabled={busy}>
              {busy ? 'Saving…' : task ? 'Save changes' : 'Create task'}
            </button>
          )}
        </div>
      </form>
      {task && (
        <>
          <section className="task-status-section">
            <label>
              Move to
              <select
                aria-label="Task status"
                value={task.status}
                disabled={!editable || busy}
                onChange={async (e) => {
                  const status = e.target.value
                  try {
                    const result = await change<Workspace>(
                      `/tasks/${task.id}/move`,
                      'POST',
                      {
                        toStatus: status,
                        toIndex: w.board.columns
                          .find((c) => c.status === status)!
                          .taskIds.filter((id) => id !== task.id).length,
                      },
                    )
                    if (version === w.version) setVersion(result.version)
                  } catch (err) {
                    setError(err)
                  }
                }}
              >
                {statuses.map((s) => (
                  <option key={s} value={s}>
                    {statusNames[s]}
                  </option>
                ))}
              </select>
            </label>
            <div className="move-order">
              <span className="muted">Position in column</span>
              {[-1, 1].map((direction) => {
                const column = w.board.columns.find(
                  (c) => c.status === task.status,
                )!
                const index = column.taskIds.indexOf(task.id)
                return (
                  <button
                    key={direction}
                    type="button"
                    className="icon-button"
                    aria-label={
                      direction < 0 ? 'Move task earlier' : 'Move task later'
                    }
                    disabled={
                      !editable ||
                      busy ||
                      index + direction < 0 ||
                      index + direction >= column.taskIds.length
                    }
                    onClick={async () => {
                      try {
                        const result = await change<Workspace>(
                          `/tasks/${task.id}/move`,
                          'POST',
                          { toStatus: task.status, toIndex: index + direction },
                        )
                        if (version === w.version) setVersion(result.version)
                      } catch (err) {
                        setError(err)
                      }
                    }}
                  >
                    {direction < 0 ? (
                      <ArrowUp size={16} />
                    ) : (
                      <ArrowDown size={16} />
                    )}
                  </button>
                )
              })}
            </div>
          </section>
          <section className="comments-section">
            <div className="section-heading">
              <h3>Conversation</h3>
              <span className="count">{task.comments.length}</span>
            </div>
            {task.comments.length === 0 && (
              <p className="muted small-text">
                No comments yet. A good place to share context or ask a
                question.
              </p>
            )}
            {task.comments.map((c) => {
              const author =
                w.members.find((m) => m.userId === c.authorId)?.displayName ??
                'Former member'
              return (
                <article className="comment" key={c.id}>
                  <span className="avatar small">{initials(author)}</span>
                  <div>
                    <div className="comment-meta">
                      <strong>{author}</strong>
                      <time>{new Date(c.createdAt).toLocaleString()}</time>
                    </div>
                    <p>{c.text}</p>
                  </div>
                </article>
              )
            })}
            {editable && (
              <form
                onSubmit={async (e) => {
                  e.preventDefault()
                  setCommentError(null)
                  try {
                    const result = await change<Workspace>(
                      `/tasks/${task.id}/comments`,
                      'POST',
                      { text: comment },
                    )
                    setComment('')
                    if (version === w.version) setVersion(result.version)
                  } catch (err) {
                    setCommentError(err)
                  }
                }}
                className="comment-form"
              >
                <ErrorMessage error={commentError} />
                <label>
                  Comment as {user.displayName}
                  <textarea
                    required
                    maxLength={500}
                    rows={2}
                    value={comment}
                    onChange={(e) => setComment(e.target.value)}
                    placeholder="Keep the conversation moving…"
                  />
                </label>
                <button
                  className="button secondary"
                  disabled={busy || !comment.trim()}
                >
                  Post comment
                </button>
              </form>
            )}
          </section>
          <TaskActivity taskId={task.id} />
          <div className="task-timestamps muted">
            Created {date(task.createdAt)} · Updated {date(task.updatedAt)}
          </div>
        </>
      )}
      {archive && (
        <Confirm
          title="Archive this task?"
          text="The task will leave the board. Its history stays in the workspace, and it cannot be edited again."
          onClose={() => setArchive(false)}
          busy={busy}
          onConfirm={() => {
            void change(`/tasks/${task!.id}`, 'DELETE')
              .then(onClose)
              .catch((e) => {
                setArchive(false)
                setError(e)
              })
          }}
        />
      )}
    </Modal>
  )
}
