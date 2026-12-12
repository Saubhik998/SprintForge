import {
  lazy,
  Suspense,
  useEffect,
  useState,
  type FormEvent,
  type ReactNode,
} from 'react'
import {
  BrowserRouter,
  Link,
  NavLink,
  Navigate,
  Route,
  Routes,
  useNavigate,
  useParams,
} from 'react-router-dom'
import {
  QueryClient,
  QueryClientProvider,
  useQuery,
  useQueryClient,
} from '@tanstack/react-query'
import {
  Activity,
  ArrowLeft,
  ArrowRight,
  Bell,
  ChevronDown,
  CircleHelp,
  Eye,
  EyeOff,
  FolderKanban,
  LayoutDashboard,
  LogOut,
  Menu,
  Plus,
  Rocket,
  ShieldCheck,
  Users,
  X,
  Zap,
} from 'lucide-react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { zodResolver } from '@hookform/resolvers/zod'
import { api, ApiError, refreshCsrf } from './shared/api'
import {
  initials,
  type Inbox,
  type User,
  type Workspace,
  type WorkspaceSummary,
} from './shared/types'
import { Empty, ErrorMessage, Loading, Logo, Modal } from './shared/ui'
import { useRealtime } from './shared/realtime'
import { Account, WorkspaceContext, useAccount } from './shared/context'
const BoardPage = lazy(() =>
  import('./features/BoardPage').then((m) => ({ default: m.BoardPage })),
)
const OverviewPage = lazy(() =>
  import('./features/WorkspacePages').then((m) => ({
    default: m.OverviewPage,
  })),
)
const SprintsPage = lazy(() =>
  import('./features/WorkspacePages').then((m) => ({ default: m.SprintsPage })),
)
const ActivityPage = lazy(() =>
  import('./features/WorkspacePages').then((m) => ({
    default: m.ActivityPage,
  })),
)
const MembersPage = lazy(() =>
  import('./features/WorkspacePages').then((m) => ({ default: m.MembersPage })),
)
const NotificationsPage = lazy(() =>
  import('./features/WorkspacePages').then((m) => ({
    default: m.NotificationsPage,
  })),
)

const client = new QueryClient({
  defaultOptions: {
    queries: {
      staleTime: 15000,
      retry: (count, error) =>
        !(error instanceof ApiError && error.status < 500) && count < 1,
    },
    mutations: { retry: false },
  },
})

export default function App() {
  return (
    <QueryClientProvider client={client}>
      <BrowserRouter>
        <Session />
      </BrowserRouter>
    </QueryClientProvider>
  )
}
function Session() {
  const cache = useQueryClient()
  const session = useQuery({
    queryKey: ['session'],
    queryFn: () => api<User>('/auth/me'),
    retry: false,
  })
  useEffect(() => {
    const expire = () => {
      void cache.cancelQueries()
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      cache.setQueryData(['session'], null)
    }
    window.addEventListener('session-expired', expire)
    return () => window.removeEventListener('session-expired', expire)
  }, [cache])
  if (session.isPending) return <Loading />
  if (
    session.error &&
    !(session.error instanceof ApiError && session.error.status === 401)
  )
    return (
      <div className="connection-error">
        <Logo />
        <ErrorMessage error={session.error} />
        <button className="button" onClick={() => void session.refetch()}>
          Try again
        </button>
      </div>
    )
  const user =
    session.error instanceof ApiError && session.error.status === 401
      ? null
      : session.data
  return (
    <Account.Provider value={user ?? null}>
      <Routes>
        <Route
          path="/login"
          element={
            user ? (
              <Navigate
                to={
                  sessionStorage.getItem('sprintforge-invite') ? '/join' : '/'
                }
                replace
              />
            ) : (
              <AuthPage />
            )
          }
        />
        <Route path="/join" element={<InvitePage />} />
        <Route
          path="/"
          element={
            user ? <WorkspacePicker /> : <Navigate to="/login" replace />
          }
        />
        <Route
          path="/workspaces/:id/:page"
          element={user ? <WorkspaceShell /> : <Navigate to="/login" replace />}
        />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </Account.Provider>
  )
}
const authSchema = z.object({
  email: z.email('Enter a valid email address.'),
  password: z.string().min(12, 'Use at least 12 characters.').max(128),
  displayName: z.string().max(80).optional(),
})
type AuthFields = z.infer<typeof authSchema>
function AuthPage() {
  const [register, setRegister] = useState(false),
    [show, setShow] = useState(false),
    [error, setError] = useState<unknown>(null)
  const cache = useQueryClient()
  const form = useForm<AuthFields>({
    resolver: zodResolver(authSchema),
    defaultValues: { email: '', password: '', displayName: '' },
  })
  const submit = form.handleSubmit(async (fields) => {
    setError(null)
    try {
      await refreshCsrf()
      if (register) {
        if (!fields.displayName?.trim()) {
          form.setError('displayName', { message: 'Enter your name.' })
          return
        }
        await api('/auth/register', 'POST', fields)
      }
      const user = await api<User>('/auth/login', 'POST', {
        email: fields.email,
        password: fields.password,
      })
      await refreshCsrf()
      await cache.cancelQueries()
      cache.removeQueries({ predicate: (q) => q.queryKey[0] !== 'session' })
      cache.setQueryData(['session'], user)
    } catch (e) {
      setError(e)
    }
  })
  return (
    <div className="auth-layout">
      <section className="auth-story">
        <Link to="/" className="brand-link">
          <Logo />
        </Link>
        <div className="auth-pitch">
          <span className="eyebrow">
            <span className="tiny-dot" /> A little structure. A lot of momentum.
          </span>
          <h1>
            Great work
            <br />
            starts with
            <br />
            <span>a shared plan.</span>
          </h1>
          <p>
            Bring your team, tasks, and next big milestone together. Make room
            for the work that matters.
          </p>
          <div className="story-flow">
            <span>
              <FolderKanban size={19} />
              Plan it
            </span>
            <ArrowRight size={16} />
            <span>
              <Users size={19} />
              Build together
            </span>
            <ArrowRight size={16} />
            <span>
              <Rocket size={19} />
              Ship it
            </span>
          </div>
        </div>
        <div className="auth-footer">
          <ShieldCheck size={17} />
          Private workspaces. Real collaboration.
        </div>
        <div className="decor-grid" aria-hidden="true" />
      </section>
      <main className="auth-form-section">
        <div className="auth-form-wrap">
          <div className="auth-mobile-logo">
            <Logo />
          </div>
          <span className="eyebrow">YOUR NEXT SPRINT STARTS HERE</span>
          <h2>{register ? 'Make space for great work.' : 'Welcome back.'}</h2>
          <p className="muted">
            {register
              ? 'Create your account and bring your team together.'
              : 'Sign in to pick up where your team left off.'}
          </p>
          <form onSubmit={submit} className="form-stack">
            <ErrorMessage error={error} />
            {register && (
              <label>
                Your name
                <input
                  autoComplete="name"
                  maxLength={80}
                  {...form.register('displayName')}
                  placeholder="Alex Morgan"
                  aria-invalid={!!form.formState.errors.displayName}
                />
                <span className="field-error">
                  {form.formState.errors.displayName?.message}
                </span>
              </label>
            )}
            <label>
              Email address
              <input
                type="email"
                autoComplete="email"
                {...form.register('email')}
                placeholder="you@company.com"
                aria-invalid={!!form.formState.errors.email}
              />
              <span className="field-error">
                {form.formState.errors.email?.message}
              </span>
            </label>
            <label>
              Password
              <div className="password-input">
                <input
                  type={show ? 'text' : 'password'}
                  autoComplete={register ? 'new-password' : 'current-password'}
                  {...form.register('password')}
                  placeholder="At least 12 characters"
                  aria-invalid={!!form.formState.errors.password}
                />
                <button
                  type="button"
                  className="icon-button"
                  onClick={() => setShow(!show)}
                  aria-label={show ? 'Hide password' : 'Show password'}
                >
                  {show ? <EyeOff size={18} /> : <Eye size={18} />}
                </button>
              </div>
              <span className="field-error">
                {form.formState.errors.password?.message}
              </span>
            </label>
            <button
              className="button auth-submit"
              disabled={form.formState.isSubmitting}
            >
              {form.formState.isSubmitting
                ? 'One moment…'
                : register
                  ? 'Create account'
                  : 'Sign in'}
              <ArrowRight size={17} />
            </button>
          </form>
          <div className="auth-switch">
            {register ? 'Already part of a team?' : 'New to SprintForge?'}{' '}
            <button
              className="text-button"
              onClick={() => {
                setRegister(!register)
                setError(null)
                form.clearErrors()
              }}
            >
              {register ? 'Sign in' : 'Create an account'}
            </button>
          </div>
          <div className="auth-note">
            <ShieldCheck size={17} />
            <span>
              Your workspace is private. Teammates join by invitation.
            </span>
          </div>
        </div>
      </main>
    </div>
  )
}
function InvitePage() {
  const user = useAccount(),
    navigate = useNavigate(),
    cache = useQueryClient()
  const [invite] = useState<{ workspaceId: string; token: string } | null>(
    () => {
      const hash = new URLSearchParams(location.hash.slice(1))
      if (hash.get('workspace') && hash.get('token')) {
        sessionStorage.setItem(
          'sprintforge-invite',
          JSON.stringify({
            workspaceId: hash.get('workspace'),
            token: hash.get('token'),
          }),
        )
        history.replaceState(null, '', '/join')
      }
      try {
        return JSON.parse(
          sessionStorage.getItem('sprintforge-invite') ?? 'null',
        )
      } catch {
        return null
      }
    },
  )
  const [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false)
  return (
    <main className="standalone">
      <Logo />
      <div className="panel invitation">
        <span className="section-icon">
          <Users />
        </span>
        <h1>You’re invited.</h1>
        <p className="muted">
          Join a private workspace and start building with your team.
        </p>
        <ErrorMessage error={error} />
        {!invite ? (
          <p>
            This invitation is missing its private link. Ask the workspace owner
            for a new one.
          </p>
        ) : !user ? (
          <>
            <p>
              Sign in or create an account with the email address that received
              this invitation.
            </p>
            <Link className="button" to="/login">
              Continue to sign in
              <ArrowRight size={16} />
            </Link>
          </>
        ) : (
          <>
            <p>
              Accept as <strong>{user.email}</strong>. The invitation must match
              this email.
            </p>
            <button
              className="button"
              disabled={busy}
              onClick={async () => {
                setBusy(true)
                try {
                  const w = await api<Workspace>(
                    '/invites/accept',
                    'POST',
                    invite,
                  )
                  sessionStorage.removeItem('sprintforge-invite')
                  await cache.invalidateQueries({ queryKey: ['workspaces'] })
                  navigate(`/workspaces/${w.id}/board`)
                } catch (e) {
                  setError(e)
                } finally {
                  setBusy(false)
                }
              }}
            >
              {busy ? 'Joining…' : 'Accept invitation'}
            </button>
          </>
        )}
        <Link className="subtle-link" to="/">
          Back to workspaces
        </Link>
      </div>
    </main>
  )
}
function WorkspacePicker() {
  const user = useAccount(),
    cache = useQueryClient(),
    navigate = useNavigate()
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api<WorkspaceSummary[]>('/workspaces'),
  })
  const [create, setCreate] = useState(false),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false)
  async function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault()
    setBusy(true)
    setError(null)
    try {
      const w = await api<Workspace>('/workspaces', 'POST', {
        name: new FormData(e.currentTarget).get('name'),
      })
      await cache.invalidateQueries({ queryKey: ['workspaces'] })
      navigate(`/workspaces/${w.id}/board`)
    } catch (err) {
      setError(err)
    } finally {
      setBusy(false)
    }
  }
  return (
    <div className="picker">
      <header className="picker-header">
        <Logo />
        <div className="row">
          <span className="muted">{user.displayName}</span>
          <SignOut />
        </div>
      </header>
      <main>
        <span className="eyebrow">YOUR TEAM’S HOME BASE</span>
        <div className="page-heading">
          <div>
            <h1>Good work happens together.</h1>
            <p className="muted">
              Choose a workspace, or create a fresh place for your next idea.
            </p>
          </div>
          <button className="button" onClick={() => setCreate(true)}>
            <Plus size={17} />
            Create workspace
          </button>
        </div>
        {workspaces.isPending ? (
          <Loading />
        ) : workspaces.error ? (
          <>
            <ErrorMessage error={workspaces.error} />
            <button
              className="button secondary"
              onClick={() => void workspaces.refetch()}
            >
              Try again
            </button>
          </>
        ) : (
          <div className="workspace-grid">
            {workspaces.data?.map((w) => (
              <Link
                className="workspace-card"
                key={w.id}
                to={`/workspaces/${w.id}/board`}
              >
                <div className="workspace-card-top">
                  <span className="workspace-symbol">{initials(w.name)}</span>
                  <span className="role-badge">{w.role}</span>
                </div>
                <h2>{w.name}</h2>
                <p>
                  <Users size={15} />
                  {w.memberCount} {w.memberCount === 1 ? 'member' : 'members'}
                  <span>·</span>
                  {w.taskCount} tasks
                </p>
                <div className="workspace-card-bottom">
                  Open workspace
                  <ArrowRight size={17} />
                </div>
              </Link>
            ))}
            <button className="workspace-new" onClick={() => setCreate(true)}>
              <span className="empty-icon">
                <Plus size={26} />
              </span>
              <strong>
                {workspaces.data?.length
                  ? 'Make room for another idea'
                  : 'Your first workspace awaits'}
              </strong>
              <span>Start a project. Invite your people.</span>
            </button>
          </div>
        )}
        <div className="picker-tip">
          <CircleHelp size={18} />
          <p>
            Joining an existing team? Open the private invitation link shared by
            your workspace owner.
          </p>
        </div>
      </main>
      {create && (
        <Modal title="Create a workspace" onClose={() => setCreate(false)}>
          <p className="muted">
            A shared home for your team’s tasks, sprints, and progress.
          </p>
          <form className="form-stack" onSubmit={submit}>
            <ErrorMessage error={error} />
            <label>
              Workspace name
              <input
                autoFocus
                required
                name="name"
                maxLength={80}
                placeholder="e.g. Website Launch"
              />
            </label>
            <div className="modal-actions">
              <button
                type="button"
                className="button secondary"
                onClick={() => setCreate(false)}
              >
                Cancel
              </button>
              <button className="button" disabled={busy}>
                {busy ? 'Creating…' : 'Create workspace'}
              </button>
            </div>
          </form>
        </Modal>
      )}
    </div>
  )
}
function SignOut() {
  const cache = useQueryClient(),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false)
  return (
    <>
      <button
        className="icon-button"
        aria-label="Sign out"
        disabled={busy}
        onClick={async () => {
          setBusy(true)
          try {
            await api('/auth/logout', 'POST')
            await refreshCsrf()
            await cache.cancelQueries()
            cache.removeQueries({
              predicate: (q) => q.queryKey[0] !== 'session',
            })
            cache.setQueryData(['session'], null)
          } catch (e) {
            setError(e)
          } finally {
            setBusy(false)
          }
        }}
      >
        <LogOut size={18} />
      </button>
      <ErrorMessage error={error} />
    </>
  )
}
const navigation = [
  { path: 'overview', label: 'Overview', icon: LayoutDashboard },
  { path: 'board', label: 'Board', icon: FolderKanban },
  { path: 'sprints', label: 'Sprints', icon: Zap },
  { path: 'activity', label: 'Activity', icon: Activity },
  { path: 'members', label: 'Members', icon: Users },
]
function WorkspaceShell() {
  const { id = '', page = 'board' } = useParams(),
    cache = useQueryClient(),
    user = useAccount()
  const workspace = useQuery({
    queryKey: ['workspace', id],
    queryFn: () => api<Workspace>(`/workspaces/${id}`),
  })
  const workspaces = useQuery({
    queryKey: ['workspaces'],
    queryFn: () => api<WorkspaceSummary[]>('/workspaces'),
  })
  const inbox = useQuery({
    queryKey: ['workspace', id, 'notifications'],
    queryFn: () => api<Inbox>(`/workspaces/${id}/notifications`),
    enabled: !!workspace.data && !workspace.error,
  })
  const [mobile, setMobile] = useState(false),
    [switcher, setSwitcher] = useState(false),
    [error, setError] = useState<unknown>(),
    [busy, setBusy] = useState(false)
  const connection = useRealtime(id, !!workspace.data && !workspace.error)
  if (workspace.isPending) return <Loading />
  if (workspace.error || !workspace.data)
    return (
      <main className="standalone">
        <Logo />
        <div className="panel">
          <Empty title="Workspace unavailable">
            <p>
              Your access may have changed, or this workspace has been archived.
            </p>
          </Empty>
          <ErrorMessage error={workspace.error} />
          <Link to="/" className="button secondary">
            <ArrowLeft size={16} />
            Your workspaces
          </Link>
        </div>
      </main>
    )
  const w = workspace.data
  async function change<T = Workspace>(
    path: string,
    method = 'POST',
    body?: unknown,
    version?: number,
  ): Promise<T> {
    setBusy(true)
    setError(null)
    try {
      const result = await api<T>(
        `/workspaces/${id}${path}`,
        method,
        body,
        version ?? w.version,
      )
      await Promise.all([
        cache.invalidateQueries({ queryKey: ['workspace', id] }),
        cache.invalidateQueries({ queryKey: ['workspaces'] }),
      ])
      return result
    } catch (e) {
      setError(e)
      if (
        e instanceof ApiError &&
        (e.status === 409 || e.status === 403 || e.status === 404)
      )
        await cache.invalidateQueries({ queryKey: ['workspace', id] })
      throw e
    } finally {
      setBusy(false)
    }
  }
  const content: Record<string, ReactNode> = {
    overview: <OverviewPage />,
    board: <BoardPage />,
    sprints: <SprintsPage />,
    activity: <ActivityPage />,
    members: <MembersPage />,
    notifications: <NotificationsPage />,
  }
  return (
    <WorkspaceContext.Provider value={{ w, busy, change }}>
      <div className="app-shell">
        {mobile && (
          <button
            className="sidebar-scrim"
            aria-label="Close navigation"
            onClick={() => setMobile(false)}
          />
        )}
        <aside className={`sidebar ${mobile ? 'is-open' : ''}`}>
          <div className="sidebar-brand">
            <Link to="/" className="brand-link">
              <Logo />
            </Link>
            <button
              className="icon-button mobile-only"
              onClick={() => setMobile(false)}
              aria-label="Close navigation"
            >
              <X size={20} />
            </button>
          </div>
          <div className="workspace-switch">
            <button
              onClick={() => setSwitcher(!switcher)}
              className="switch-button"
              aria-expanded={switcher}
            >
              <span className="workspace-symbol small">{initials(w.name)}</span>
              <span>
                <strong>{w.name}</strong>
                <small>{w.role} workspace</small>
              </span>
              <ChevronDown size={16} />
            </button>
            {switcher && (
              <div className="switch-menu">
                {workspaces.data?.map((ws) => (
                  <Link
                    key={ws.id}
                    onClick={() => {
                      setMobile(false)
                      setSwitcher(false)
                      setError(null)
                    }}
                    to={`/workspaces/${ws.id}/board`}
                  >
                    {ws.name}
                  </Link>
                ))}
                <Link to="/">
                  All workspaces & create new
                  <ArrowRight size={14} />
                </Link>
              </div>
            )}
          </div>
          <span className="nav-label">WORKSPACE</span>
          <nav>
            {navigation.map((n) => (
              <NavLink
                onClick={() => {
                  setMobile(false)
                  setSwitcher(false)
                  setError(null)
                }}
                key={n.path}
                to={`/workspaces/${id}/${n.path}`}
              >
                <n.icon size={19} />
                {n.label}
                {n.path === 'board' && (
                  <span className="nav-count" aria-hidden="true">
                    {w.board.tasks.filter((t) => !t.archived).length}
                  </span>
                )}
              </NavLink>
            ))}
          </nav>
          <div className="sidebar-bottom">
            <div className="workspace-note">
              <span className="note-icon">
                <Zap size={18} />
              </span>
              <strong>Small steps. Shared momentum.</strong>
              <p>A clear plan makes space for your best work.</p>
            </div>
            <div className="profile">
              <span className="avatar">{initials(user.displayName)}</span>
              <span>
                <strong>{user.displayName}</strong>
                <small>{w.role}</small>
              </span>
              <SignOut />
            </div>
          </div>
        </aside>
        <div className="main-shell">
          <header className="topbar">
            <div className="row">
              <button
                className="icon-button mobile-only"
                aria-label="Open navigation"
                onClick={() => setMobile(true)}
              >
                <Menu size={21} />
              </button>
              <Link to="/" className="breadcrumb-workspace">
                {w.name}
              </Link>
              <span className="breadcrumb-divider">/</span>
              <span>
                {page === 'notifications'
                  ? 'Inbox'
                  : (navigation.find((n) => n.path === page)?.label ?? 'Board')}
              </span>
            </div>
            <div className="row topbar-right">
              <span
                className={`connection ${connection === 'Live' ? 'connected' : ''}`}
                role="status"
              >
                <i />
                {connection === 'Live' ? 'Live updates' : connection}
              </span>
              <Link
                className={`notification-button ${page === 'notifications' ? 'active' : ''}`}
                to={`/workspaces/${id}/notifications`}
                aria-label={`Inbox${inbox.data?.unread ? `, ${inbox.data.unread} unread` : ''}`}
              >
                <Bell size={19} />
                {!!inbox.data?.unread && <span>{inbox.data.unread}</span>}
              </Link>
              <span className="avatar small">{initials(user.displayName)}</span>
            </div>
          </header>
          <main className="workspace-content">
            <div className="workspace-error">
              <ErrorMessage error={error} />
            </div>
            <Suspense fallback={<Loading />}>
              {content[page] ?? (
                <Navigate to={`/workspaces/${id}/board`} replace />
              )}
            </Suspense>
          </main>
          <footer className="app-footer">
            <span>
              <ShieldCheck size={13} />
              Private workspace
            </span>
            <span>Built for your next big thing.</span>
          </footer>
        </div>
      </div>
    </WorkspaceContext.Provider>
  )
}
