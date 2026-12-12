import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useInfiniteQuery, useQuery } from '@tanstack/react-query'
import {
  Activity as ActivityIcon,
  ArrowRight,
  Bell,
  CalendarDays,
  Check,
  CheckCheck,
  CheckCircle2,
  Clock3,
  Copy,
  Flag,
  FolderKanban,
  Mail,
  Pencil,
  Plus,
  Rocket,
  Target,
  Trash2,
  Users,
  Zap,
} from 'lucide-react'
import { useWorkspace } from '../shared/context'
import { api } from '../shared/api'
import {
  canManage,
  date,
  initials,
  type Activity,
  type Dashboard,
  type Inbox,
  type Notification,
  type Page,
  type Sprint,
  type Workspace,
} from '../shared/types'
import { Confirm, Empty, ErrorMessage, Loading, Modal } from '../shared/ui'

export function OverviewPage() {
  const { w } = useWorkspace()
  const metrics = useQuery({
    queryKey: ['workspace', w.id, 'dashboard'],
    queryFn: () => api<Dashboard>(`/workspaces/${w.id}/dashboard`),
  })
  const activity = useQuery({
    queryKey: ['workspace', w.id, 'recent-activity'],
    queryFn: () => api<Page<Activity>>(`/workspaces/${w.id}/activity?limit=5`),
  })
  if (metrics.isPending) return <Loading />
  if (metrics.error)
    return (
      <>
        <ErrorMessage error={metrics.error} />
        <button
          className="button secondary"
          onClick={() => void metrics.refetch()}
        >
          Try again
        </button>
      </>
    )
  const d = metrics.data!
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">THE BIG PICTURE</span>
          <h1>
            A little clarity. A lot of progress
            <span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Here’s where {w.name} stands. Every number comes from your team’s
            work.
          </p>
        </div>
        <Link relative="path" className="button secondary" to={`../board`}>
          <FolderKanban size={17} />
          Open board
        </Link>
      </div>
      <div className="stats-grid">
        {[
          {
            label: 'Open tasks',
            value: d.open,
            icon: FolderKanban,
            color: 'indigo',
            help: 'Ready, in motion, or in review',
          },
          {
            label: 'Completed',
            value: d.done,
            icon: CheckCircle2,
            color: 'teal',
            help: 'Good work, brought over the line',
          },
          {
            label: 'Overdue',
            value: d.overdue,
            icon: Clock3,
            color: 'amber',
            help: 'A few things that need attention',
          },
          {
            label: 'Team members',
            value: w.members.length,
            icon: Users,
            color: 'violet',
            help: 'People making things happen',
          },
        ].map((s) => (
          <article className="stat-card" key={s.label}>
            <div className="stat-top">
              <span>{s.label}</span>
              <span className={`stat-icon ${s.color}`}>
                <s.icon size={19} />
              </span>
            </div>
            <strong>{s.value}</strong>
            <p>{s.help}</p>
          </article>
        ))}
      </div>
      <div className="overview-grid">
        <section className="panel sprint-overview">
          <div className="section-heading">
            <span className="section-icon">
              <Zap size={20} />
            </span>
            <h2>Current sprint</h2>
            <Link relative="path" className="text-button" to="../sprints">
              View sprints
              <ArrowRight size={15} />
            </Link>
          </div>
          {d.activeSprintName ? (
            <>
              <span className="pill teal">
                <span className="tiny-dot" />
                In motion
              </span>
              <h3 className="sprint-name">{d.activeSprintName}</h3>
              <div className="progress-label">
                <span>
                  {d.sprintDone} of {d.sprintTotal} tasks completed
                </span>
                <strong>{Math.round(d.sprintPercentage)}%</strong>
              </div>
              <progress
                max={100}
                value={d.sprintPercentage}
                aria-label="Active sprint completion"
              />
              <p className="muted small-text">
                One task at a time. You’re moving forward.
              </p>
            </>
          ) : (
            <Empty
              icon={<Flag size={26} />}
              title="Your next sprint is an open page."
            >
              <p>
                Plan a focused stretch of work and give your team a shared
                finish line.
              </p>
              <Link relative="path" className="text-button" to="../sprints">
                Plan a sprint
                <ArrowRight size={15} />
              </Link>
            </Empty>
          )}
        </section>
        <section className="panel">
          <div className="section-heading">
            <h2>Work at a glance</h2>
            <span className="pill">{d.total} total</span>
          </div>
          {d.total ? (
            <>
              <div className="completion-number">
                {Math.round((d.done / d.total) * 100)}
                <span>%</span>
              </div>
              <p className="muted">of your current tasks are complete</p>
              <div
                className="segmented-bar"
                aria-label={`${d.done} completed and ${d.open} open tasks`}
              >
                <span style={{ width: `${(d.done / d.total) * 100}%` }} />
              </div>
              <div className="legend">
                <span>
                  <i className="legend-dot teal-bg" />
                  Completed · {d.done}
                </span>
                <span>
                  <i className="legend-dot slate-bg" />
                  Open · {d.open}
                </span>
              </div>
            </>
          ) : (
            <Empty icon={<Target size={26} />} title="A fresh start.">
              <p>
                Add a task to your board to start seeing your team’s progress
                here.
              </p>
              <Link relative="path" className="text-button" to="../board">
                Head to the board
                <ArrowRight size={15} />
              </Link>
            </Empty>
          )}
        </section>
      </div>
      <section className="panel">
        <div className="section-heading">
          <h2>Recent activity</h2>
          <Link relative="path" className="text-button" to="../activity">
            View all
            <ArrowRight size={15} />
          </Link>
        </div>
        {activity.isPending ? (
          <Loading />
        ) : activity.error ? (
          <ErrorMessage error={activity.error} />
        ) : (
          <ActivityList items={activity.data?.items ?? []} />
        )}
      </section>
      {d.history.length > 0 && (
        <section className="panel history-panel">
          <div className="section-heading">
            <h2>Completed sprint history</h2>
            <span className="muted small-text">
              Snapshots captured at the finish line
            </span>
          </div>
          <div className="history-chart">
            {d.history.map((s) => (
              <div className="history-row" key={s.id}>
                <span>{s.name}</span>
                <progress
                  max={Math.max(1, s.totalCount)}
                  value={s.completedCount}
                  aria-label={`${s.name}: ${s.completedCount} of ${s.totalCount} completed`}
                />
                <strong>
                  {s.completedCount}/{s.totalCount}
                </strong>
              </div>
            ))}
          </div>
        </section>
      )}
    </>
  )
}
function ActivityList({ items }: { items: Activity[] }) {
  const { w } = useWorkspace()
  if (!items.length)
    return (
      <Empty icon={<ActivityIcon size={25} />} title="Your story starts here.">
        <p>
          Task updates and team milestones will appear as your workspace comes
          to life.
        </p>
      </Empty>
    )
  return (
    <ol className="activity-list">
      {items.map((a) => {
        const name =
          w.members.find((m) => m.userId === a.actorId)?.displayName ??
          'Former member'
        return (
          <li key={a.id}>
            <span className="avatar small">{initials(name)}</span>
            <div>
              <p>
                <strong>{name}</strong>
                <span>{a.summary}</span>
              </p>
              <span className="activity-time">
                {new Date(a.at).toLocaleString()}
              </span>
            </div>
            {a.taskId &&
              !w.board.tasks.find((t) => t.id === a.taskId)?.archived && (
                <Link
                  relative="path"
                  className="icon-button"
                  to={`../board?task=${a.taskId}`}
                  aria-label="View task"
                >
                  <ArrowRight size={16} />
                </Link>
              )}
          </li>
        )
      })}
    </ol>
  )
}
export function ActivityPage() {
  const { w } = useWorkspace()
  const feed = useInfiniteQuery({
    queryKey: ['workspace', w.id, 'activity'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Page<Activity>>(
        `/workspaces/${w.id}/activity${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.nextCursor ?? undefined,
  })
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">THE WORK BEHIND THE WORK</span>
          <h1>
            Team activity<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            A shared record of what changed, who moved it forward, and when.
          </p>
        </div>
        <span className="pill">
          <ActivityIcon size={14} />
          Workspace timeline
        </span>
      </div>
      <section className="panel">
        <ErrorMessage error={feed.error} />
        {feed.isPending ? (
          <Loading />
        ) : feed.error && !feed.data ? (
          <button
            className="button secondary"
            onClick={() => void feed.refetch()}
          >
            Try again
          </button>
        ) : (
          <ActivityList
            items={feed.data?.pages.flatMap((p) => p.items) ?? []}
          />
        )}
        {feed.hasNextPage && (
          <button
            className="button secondary load-more"
            disabled={feed.isFetchingNextPage}
            onClick={() => void feed.fetchNextPage()}
          >
            {feed.isFetchingNextPage ? 'Loading…' : 'Load earlier activity'}
          </button>
        )}
      </section>
    </>
  )
}
export function SprintsPage() {
  const { w, busy, change } = useWorkspace()
  const [editing, setEditing] = useState<Sprint | 'new' | null>(null),
    [complete, setComplete] = useState<Sprint | null>(null),
    [error, setError] = useState<unknown>()
  const manager = canManage(w.role)
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">FOCUS. BUILD. FIND YOUR RHYTHM.</span>
          <h1>
            One sprint closer<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Give the next stretch of work a clear purpose and a shared finish
            line.
          </p>
        </div>
        {manager && (
          <button className="button" onClick={() => setEditing('new')}>
            <Plus size={17} />
            Plan sprint
          </button>
        )}
      </div>
      <ErrorMessage error={error} />
      {!w.sprints.length ? (
        <section className="panel">
          <Empty
            icon={<Rocket size={30} />}
            title="Big goals. Small, focused sprints."
          >
            <p>
              Plan your first sprint, then add tasks from the board.
              <br />
              You can keep one sprint active at a time.
            </p>
            {manager && (
              <button className="button" onClick={() => setEditing('new')}>
                <Plus size={16} />
                Plan your first sprint
              </button>
            )}
          </Empty>
        </section>
      ) : (
        <div className="sprint-list">
          {[...w.sprints]
            .sort(
              (a, b) =>
                ({ Active: 0, Planned: 1, Completed: 2 })[a.state] -
                { Active: 0, Planned: 1, Completed: 2 }[b.state],
            )
            .map((s) => {
              const tasks = w.board.tasks.filter(
                  (t) => !t.archived && t.sprintId === s.id,
                ),
                done =
                  s.state === 'Completed'
                    ? s.completedCount
                    : tasks.filter((t) => t.status === 'Done').length,
                total = s.state === 'Completed' ? s.totalCount : tasks.length
              return (
                <section
                  className={`panel sprint-card ${s.state === 'Active' ? 'sprint-active' : ''}`}
                  key={s.id}
                >
                  <div className="section-heading">
                    <span className="section-icon">
                      <Zap size={21} />
                    </span>
                    <h2>{s.name}</h2>
                    <span
                      className={`pill ${s.state === 'Active' ? 'teal' : ''}`}
                    >
                      {s.state === 'Completed' && <Check size={13} />}
                      {s.state}
                    </span>
                  </div>
                  <div className="sprint-card-body">
                    <div>
                      <p className="date-range">
                        <CalendarDays size={16} />
                        {date(s.startAt)}
                        <ArrowRight size={14} />
                        {date(s.endAt)}
                      </p>
                      <div className="progress-label">
                        <span>
                          {done} of {total} tasks completed
                          {s.state === 'Completed' ? ' at completion' : ''}
                        </span>
                        <strong>
                          {total ? Math.round((done / total) * 100) : 0}%
                        </strong>
                      </div>
                      <progress
                        max={Math.max(1, total)}
                        value={done}
                        aria-label={`${s.name} completion`}
                      />
                    </div>
                    <div className="sprint-actions">
                      {s.state !== 'Completed' && (
                        <Link
                          relative="path"
                          to={`../board`}
                          className="button secondary"
                        >
                          Manage tasks
                          <ArrowRight size={15} />
                        </Link>
                      )}
                      {manager && s.state === 'Planned' && (
                        <>
                          <button
                            className="icon-button"
                            aria-label={`Edit ${s.name}`}
                            onClick={() => setEditing(s)}
                          >
                            <Pencil size={17} />
                          </button>
                          <button
                            className="button"
                            disabled={
                              busy ||
                              w.sprints.some((x) => x.state === 'Active')
                            }
                            onClick={() => {
                              void change(`/sprints/${s.id}/start`).catch(
                                setError,
                              )
                            }}
                          >
                            Start sprint
                          </button>
                        </>
                      )}
                      {manager && s.state === 'Active' && (
                        <button
                          className="button"
                          onClick={() => setComplete(s)}
                          disabled={busy}
                        >
                          <CheckCheck size={16} />
                          Complete sprint
                        </button>
                      )}
                    </div>
                  </div>
                  {s.state !== 'Completed' && tasks.length > 0 && (
                    <div className="sprint-tasks">
                      {tasks.map((t) => (
                        <Link
                          relative="path"
                          key={t.id}
                          to={`../board?task=${t.id}`}
                        >
                          <span className={`status-dot status-${t.status}`} />
                          <span className="task-key">{t.key}</span>
                          <span>{t.title}</span>
                          <ArrowRight size={14} />
                        </Link>
                      ))}
                    </div>
                  )}
                </section>
              )
            })}
        </div>
      )}
      {editing && (
        <SprintEditor
          sprint={editing === 'new' ? undefined : editing}
          onClose={() => setEditing(null)}
        />
      )}
      {complete && (
        <Confirm
          title={`Complete ${complete.name}?`}
          text="Completed metrics will be saved as a permanent snapshot. Unfinished tasks will leave this sprint and return to the backlog pool; their board status stays the same."
          busy={busy}
          onClose={() => setComplete(null)}
          onConfirm={() => {
            void change(`/sprints/${complete.id}/complete`)
              .then(() => setComplete(null))
              .catch((e) => {
                setComplete(null)
                setError(e)
              })
          }}
        />
      )}
    </>
  )
}
function SprintEditor({
  sprint,
  onClose,
}: {
  sprint?: Sprint
  onClose: () => void
}) {
  const { w, busy, change } = useWorkspace(),
    [version] = useState(w.version),
    [error, setError] = useState<unknown>()
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    const data = new FormData(e.currentTarget)
    try {
      await change(
        sprint ? `/sprints/${sprint.id}` : '/sprints',
        sprint ? 'PATCH' : 'POST',
        {
          name: data.get('name'),
          startAt: `${data.get('startAt')}T00:00:00Z`,
          endAt: `${data.get('endAt')}T23:59:59Z`,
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
      title={sprint ? 'Edit sprint plan' : 'Plan your next sprint'}
      onClose={onClose}
    >
      <p className="muted">A focused timebox for the work that matters next.</p>
      <form className="form-stack" onSubmit={submit}>
        <ErrorMessage error={error} />
        <label>
          Sprint name
          <input
            autoFocus
            name="name"
            required
            maxLength={80}
            defaultValue={sprint?.name}
            placeholder="e.g. Launch essentials"
          />
        </label>
        <div className="form-grid">
          <label>
            Starts
            <input
              type="date"
              name="startAt"
              required
              defaultValue={sprint?.startAt.slice(0, 10)}
            />
          </label>
          <label>
            Ends
            <input
              type="date"
              name="endAt"
              required
              defaultValue={sprint?.endAt.slice(0, 10)}
            />
          </label>
        </div>
        <div className="modal-actions">
          <button type="button" className="button secondary" onClick={onClose}>
            Cancel
          </button>
          <button className="button" disabled={busy}>
            {busy ? 'Saving…' : sprint ? 'Save plan' : 'Create sprint'}
          </button>
        </div>
      </form>
    </Modal>
  )
}
export function MembersPage() {
  const { w, busy, change } = useWorkspace(),
    navigate = useNavigate()
  const [invite, setInvite] = useState(false),
    [remove, setRemove] = useState<string | null>(null),
    [archive, setArchive] = useState(false),
    [rename, setRename] = useState(false),
    [error, setError] = useState<unknown>()
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">GOOD PEOPLE. SHARED PURPOSE.</span>
          <h1>
            Better, together<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            The people behind {w.name}. Invite teammates and set clear roles.
          </p>
        </div>
        {canManage(w.role) && (
          <button className="button" onClick={() => setInvite(true)}>
            <Plus size={17} />
            Invite teammate
          </button>
        )}
      </div>
      <ErrorMessage error={error} />
      <section className="panel member-panel">
        <div className="section-heading">
          <h2>Workspace members</h2>
          <span className="count">{w.members.length} / 30</span>
        </div>
        <div className="member-list">
          {w.members.map((m) => (
            <div className="member-row" key={m.userId}>
              <span className="avatar">{initials(m.displayName)}</span>
              <div className="member-info">
                <strong>{m.displayName}</strong>
                <span className="muted small-text">
                  Joined {date(m.joinedAt)}
                </span>
              </div>
              {w.role === 'Owner' && m.role !== 'Owner' ? (
                <select
                  aria-label={`Role for ${m.displayName}`}
                  value={m.role}
                  disabled={busy}
                  onChange={(e) => {
                    void change(`/members/${m.userId}`, 'PATCH', {
                      role: e.target.value,
                    }).catch(setError)
                  }}
                >
                  {['Admin', 'Member', 'Viewer'].map((r) => (
                    <option key={r}>{r}</option>
                  ))}
                </select>
              ) : (
                <span className="role-badge">{m.role}</span>
              )}
              {canManage(w.role) &&
                m.role !== 'Owner' &&
                (w.role === 'Owner' || m.role !== 'Admin') && (
                  <button
                    className="icon-button destructive"
                    aria-label={`Remove ${m.displayName}`}
                    onClick={() => setRemove(m.userId)}
                  >
                    <Trash2 size={17} />
                  </button>
                )}
            </div>
          ))}
        </div>
      </section>
      <div className="roles-note">
        <ShieldIcon />
        <p>
          <strong>A role for everyone.</strong> Owners manage the workspace.
          Admins manage sprints and members. Members work on tasks. Viewers can
          follow progress.
        </p>
      </div>
      {canManage(w.role) && (
        <section className="panel">
          <div className="section-heading">
            <h2>Pending invitations</h2>
            <span className="pill">Private links · expire after 24 hours</span>
          </div>
          {!w.invites.length ? (
            <Empty icon={<Mail size={24} />} title="No invitations waiting.">
              <p>Invite a teammate when you’re ready to build together.</p>
            </Empty>
          ) : (
            w.invites.map((i) => (
              <div className="invite-row" key={i.id}>
                <Mail size={18} />
                <div>
                  <strong>{i.email}</strong>
                  <span className="muted small-text">
                    {i.role} · Expires {new Date(i.expiresAt).toLocaleString()}
                  </span>
                </div>
                <button
                  className="button secondary"
                  disabled={busy}
                  onClick={() => {
                    void change(`/invites/${i.id}`, 'DELETE').catch(setError)
                  }}
                >
                  Revoke
                </button>
              </div>
            ))
          )}
        </section>
      )}
      {w.role === 'Owner' && (
        <section className="panel settings-panel">
          <div>
            <h2>Workspace settings</h2>
            <p className="muted">
              Give your workspace a new name, or archive it when its work is
              finished.
            </p>
          </div>
          <div className="row">
            <button
              className="button secondary"
              onClick={() => setRename(true)}
            >
              <Pencil size={15} />
              Rename
            </button>
            <button
              className="button secondary destructive"
              onClick={() => setArchive(true)}
            >
              Archive workspace
            </button>
          </div>
        </section>
      )}
      {invite && <InviteEditor onClose={() => setInvite(false)} />}
      {remove && (
        <Confirm
          title="Remove this teammate?"
          text="Their access will end immediately. Active assignments will be cleared, while historical comments stay in the workspace."
          busy={busy}
          onClose={() => setRemove(null)}
          onConfirm={() => {
            void change(`/members/${remove}`, 'DELETE')
              .then(() => setRemove(null))
              .catch((e) => {
                setRemove(null)
                setError(e)
              })
          }}
        />
      )}
      {archive && (
        <Confirm
          title="Archive this workspace?"
          text="The workspace will leave everyone’s workspace list and become inaccessible. Its records remain stored. There is no restore control in this release."
          busy={busy}
          onClose={() => setArchive(false)}
          onConfirm={() => {
            void change('', 'DELETE')
              .then(() => navigate('/'))
              .catch((e) => {
                setArchive(false)
                setError(e)
              })
          }}
        />
      )}
      {rename && (
        <Modal title="Rename workspace" onClose={() => setRename(false)}>
          <form
            className="form-stack"
            onSubmit={async (e) => {
              e.preventDefault()
              try {
                await change('', 'PATCH', {
                  name: new FormData(e.currentTarget).get('name'),
                })
                setRename(false)
              } catch (err) {
                setError(err)
              }
            }}
          >
            <label>
              Workspace name
              <input
                autoFocus
                required
                maxLength={80}
                name="name"
                defaultValue={w.name}
              />
            </label>
            <button className="button" disabled={busy}>
              Save name
            </button>
          </form>
        </Modal>
      )}
    </>
  )
}
function ShieldIcon() {
  return <Users size={20} />
}
function InviteEditor({ onClose }: { onClose: () => void }) {
  const { w, busy, change } = useWorkspace(),
    [link, setLink] = useState(''),
    [error, setError] = useState<unknown>(),
    [copied, setCopied] = useState(false)
  return (
    <Modal title="Good work needs good company." onClose={onClose}>
      <p className="muted">
        Create a private, single-use invitation. Share it directly with your
        teammate; they’ll sign in with the matching email.
      </p>
      <ErrorMessage error={error} />
      {link ? (
        <div className="form-stack">
          <div className="success-note">
            <CheckCircle2 size={18} />
            Invitation created. This link is shown only once.
          </div>
          <label>
            Private invitation link
            <textarea
              readOnly
              rows={3}
              value={link}
              onFocus={(e) => e.currentTarget.select()}
            />
          </label>
          <button
            className="button"
            onClick={async () => {
              try {
                await navigator.clipboard.writeText(link)
                setCopied(true)
              } catch {
                setError(
                  new Error(
                    'Clipboard is unavailable. Select and copy the link above.',
                  ),
                )
              }
            }}
          >
            {copied ? <Check size={16} /> : <Copy size={16} />}
            {copied ? 'Copied to clipboard' : 'Copy invitation link'}
          </button>
          <p className="muted small-text">
            Expires in 24 hours. Closing this window hides the link.
          </p>
        </div>
      ) : (
        <form
          className="form-stack"
          onSubmit={async (e) => {
            e.preventDefault()
            const data = new FormData(e.currentTarget)
            try {
              const result = await change<{ token: string }>(
                '/invites',
                'POST',
                { email: data.get('email'), role: data.get('role') },
              )
              setLink(
                `${location.origin}/join#workspace=${w.id}&token=${result.token}`,
              )
            } catch (err) {
              setError(err)
            }
          }}
        >
          <label>
            Teammate’s email
            <input
              autoFocus
              type="email"
              required
              maxLength={254}
              name="email"
              placeholder="teammate@company.com"
            />
          </label>
          <label>
            Workspace role
            <select name="role">
              <option value="Member">Member · create and manage tasks</option>
              <option value="Viewer">Viewer · follow progress</option>
            </select>
          </label>
          <div className="modal-actions">
            <button
              type="button"
              className="button secondary"
              onClick={onClose}
            >
              Cancel
            </button>
            <button className="button" disabled={busy}>
              {busy ? 'Creating…' : 'Create invitation'}
            </button>
          </div>
        </form>
      )}
    </Modal>
  )
}
export function NotificationsPage() {
  const { w, busy, change } = useWorkspace(),
    [error, setError] = useState<unknown>(),
    [marking, setMarking] = useState(false)
  const feed = useInfiniteQuery({
    queryKey: ['workspace', w.id, 'inbox-pages'],
    initialPageParam: null as string | null,
    queryFn: ({ pageParam }) =>
      api<Inbox>(
        `/workspaces/${w.id}/notifications${pageParam ? `?cursor=${encodeURIComponent(pageParam)}` : ''}`,
      ),
    getNextPageParam: (last) => last.page.nextCursor ?? undefined,
  })
  const items = feed.data?.pages.flatMap((p) => p.page.items) ?? []
  async function allRead() {
    setMarking(true)
    setError(null)
    try {
      let cursor: string | null = null
      const unread: Notification[] = []
      do {
        const result: Inbox = await api(
          `/workspaces/${w.id}/notifications?limit=100${cursor ? `&cursor=${encodeURIComponent(cursor)}` : ''}`,
        )
        unread.push(...result.page.items.filter((n) => !n.readAt))
        cursor = result.page.nextCursor
      } while (cursor)
      let version = w.version
      for (let i = 0; i < unread.length; i += 100) {
        const result = await change<Workspace>(
          '/notifications/read',
          'POST',
          { notificationIds: unread.slice(i, i + 100).map((n) => n.id) },
          version,
        )
        version = result.version
      }
    } catch (e) {
      setError(e)
    } finally {
      setMarking(false)
    }
  }
  return (
    <>
      <div className="page-heading">
        <div>
          <span className="eyebrow">THE UPDATES THAT MATTER TO YOU</span>
          <h1>
            Your inbox<span className="heading-dot">.</span>
          </h1>
          <p className="muted">
            Task assignments and conversations that need your attention.
          </p>
        </div>
        <button
          className="button secondary"
          disabled={busy || marking || !feed.data?.pages[0]?.unread}
          onClick={() => void allRead()}
        >
          <CheckCheck size={17} />
          {marking ? 'Marking…' : 'Mark all read'}
        </button>
      </div>
      <section className="panel">
        <ErrorMessage error={error ?? feed.error} />
        {feed.isPending ? (
          <Loading />
        ) : feed.error && !feed.data ? (
          <button
            className="button secondary"
            onClick={() => void feed.refetch()}
          >
            Try again
          </button>
        ) : !items.length ? (
          <Empty
            icon={<Bell size={28} />}
            title="A little quiet. A little focus."
          >
            <p>
              You’re all caught up. New assignments and relevant comments will
              appear here.
            </p>
          </Empty>
        ) : (
          <div className="inbox-list">
            {items.map((n) => {
              const task = w.board.tasks.find((t) => t.id === n.taskId)
              return (
                <article
                  className={`inbox-item ${n.readAt ? '' : 'unread'}`}
                  key={n.id}
                >
                  <span className="section-icon">
                    {n.type === 'task.assigned' ? (
                      <Flag size={18} />
                    ) : (
                      <Mail size={18} />
                    )}
                  </span>
                  <div>
                    <strong>
                      {n.type === 'task.assigned'
                        ? 'A task has your name on it.'
                        : 'The conversation moved forward.'}
                    </strong>
                    <p>
                      {task
                        ? `${task.key} · ${task.title}`
                        : 'A workspace task was updated.'}
                    </p>
                    <span className="activity-time">
                      {new Date(n.at).toLocaleString()}
                    </span>
                  </div>
                  <div className="row">
                    {task && !task.archived && (
                      <Link
                        relative="path"
                        className="icon-button"
                        aria-label={`Open ${task.key}`}
                        to={`../board?task=${task.id}`}
                      >
                        <ArrowRight size={17} />
                      </Link>
                    )}
                    {!n.readAt && (
                      <button
                        className="icon-button"
                        aria-label="Mark notification read"
                        disabled={busy}
                        onClick={() => {
                          void change('/notifications/read', 'POST', {
                            notificationIds: [n.id],
                          }).catch(setError)
                        }}
                      >
                        <Check size={17} />
                      </button>
                    )}
                  </div>
                </article>
              )
            })}
          </div>
        )}
        {feed.hasNextPage && (
          <button
            className="button secondary load-more"
            disabled={feed.isFetchingNextPage}
            onClick={() => void feed.fetchNextPage()}
          >
            Load earlier updates
          </button>
        )}
      </section>
    </>
  )
}
