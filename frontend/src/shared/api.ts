export class ApiError extends Error {
  status: number
  code: string
  constructor(status: number, code: string, message: string) {
    super(message)
    this.status = status
    this.code = code
  }
}
let csrf: string | undefined
export async function refreshCsrf() {
  const response = await fetch('/api/auth/csrf', { credentials: 'include' })
  if (!response.ok)
    throw new Error('Unable to establish a secure connection. Please reload.')
  csrf = (await response.json()).token
}
export async function api<T>(
  path: string,
  method = 'GET',
  body?: unknown,
  version?: number,
): Promise<T> {
  if (method !== 'GET' && !csrf) await refreshCsrf()
  const response = await fetch(`/api${path}`, {
    method,
    credentials: 'include',
    headers: {
      ...(body !== undefined ? { 'Content-Type': 'application/json' } : {}),
      ...(method !== 'GET' ? { 'X-CSRF-TOKEN': csrf! } : {}),
      ...(version !== undefined ? { 'If-Match': `"${version}"` } : {}),
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) {
    if (response.status === 401) csrf = undefined
    if (data.code === 'csrf_invalid') csrf = undefined
    if (response.status === 401 && !path.startsWith('/auth/'))
      window.dispatchEvent(new Event('session-expired'))
    throw new ApiError(
      response.status,
      data.code ?? 'request_failed',
      data.detail ??
        (response.status === 429
          ? 'Too many requests. Please wait a minute.'
          : 'Unable to complete the request. Please try again.'),
    )
  }
  return data as T
}
