import { afterEach, describe, expect, it, vi } from 'vitest'
import { api, ApiError, refreshCsrf } from './api'
afterEach(() => vi.unstubAllGlobals())
describe('HTTP security and error handling', () => {
  it('uses credentials, CSRF and quoted aggregate versions on writes', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValueOnce(Response.json({ token: 'request-token' }))
      .mockResolvedValueOnce(Response.json({ version: 3 }))
    vi.stubGlobal('fetch', fetcher)
    await refreshCsrf()
    await api('/workspaces/test/tasks', 'POST', { title: 'Work' }, 2)
    expect(fetcher).toHaveBeenLastCalledWith(
      '/api/workspaces/test/tasks',
      expect.objectContaining({
        credentials: 'include',
        headers: expect.objectContaining({
          'If-Match': '"2"',
          'X-CSRF-TOKEN': 'request-token',
        }),
      }),
    )
  })
  it('exposes conflicts to the caller without replaying the write', async () => {
    const fetcher = vi
      .fn()
      .mockResolvedValue(
        Response.json(
          { code: 'version_conflict', detail: 'Review latest data.' },
          { status: 409 },
        ),
      )
    vi.stubGlobal('fetch', fetcher)
    await expect(
      api('/workspaces/test/tasks', 'POST', {}, 1),
    ).rejects.toMatchObject({
      status: 409,
      code: 'version_conflict',
      message: 'Review latest data.',
    })
    expect(fetcher).toHaveBeenCalledTimes(1)
  })
  it('announces session expiry so the account and query cache can be cleared', async () => {
    vi.stubGlobal(
      'fetch',
      vi
        .fn()
        .mockResolvedValue(
          Response.json({ detail: 'Sign in.' }, { status: 401 }),
        ),
    )
    const listener = vi.fn()
    window.addEventListener('session-expired', listener)
    await expect(api('/workspaces')).rejects.toBeInstanceOf(ApiError)
    expect(listener).toHaveBeenCalledOnce()
    window.removeEventListener('session-expired', listener)
  })
})
