import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { describe, expect, it, vi } from 'vitest'
import { BoardPage } from './BoardPage'
import {
  Account,
  WorkspaceContext,
  type WorkspaceContextValue,
} from '../shared/context'
import { statuses, type Workspace } from '../shared/types'

function fixture(role: Workspace['role']): Workspace {
  return {
    id: 'w',
    name: 'Test workspace',
    version: 1,
    role,
    ownerId: 'u',
    members: [
      {
        userId: 'u',
        displayName: 'Test User',
        role,
        joinedAt: '2026-01-01T00:00:00Z',
      },
    ],
    board: {
      columns: statuses.map((status) => ({
        status,
        taskIds: status === 'Backlog' ? ['t'] : [],
      })),
      tasks: [
        {
          id: 't',
          key: 'SF-1',
          title: 'A real test task',
          description: '',
          status: 'Backlog',
          assigneeId: null,
          priority: 'Medium',
          dueAt: null,
          sprintId: null,
          estimate: null,
          archived: false,
          createdAt: '2026-01-01T00:00:00Z',
          updatedAt: '2026-01-01T00:00:00Z',
          comments: [],
        },
      ],
    },
    sprints: [],
    invites: [],
  }
}
function setup(
  role: Workspace['role'] = 'Owner',
  change = vi.fn().mockResolvedValue(fixture(role)),
) {
  const w = fixture(role)
  const cache = new QueryClient({
    defaultOptions: { queries: { enabled: false } },
  })
  render(
    <QueryClientProvider client={cache}>
      <MemoryRouter>
        <Account.Provider
          value={{
            id: 'u',
            displayName: 'Test User',
            email: 'test@example.test',
          }}
        >
          <WorkspaceContext.Provider
            value={{ w, busy: false, change } as WorkspaceContextValue}
          >
            <BoardPage />
          </WorkspaceContext.Provider>
        </Account.Provider>
      </MemoryRouter>
    </QueryClientProvider>,
  )
  return change
}
describe('Board interactions', () => {
  it('shows actual task counts and filters without fabricating cards', async () => {
    setup()
    expect(screen.getByText('1 task in view')).toBeInTheDocument()
    await userEvent.type(
      screen.getByRole('textbox', { name: 'Search tasks' }),
      'nothing matches',
    )
    expect(screen.getByText('0 tasks in view')).toBeInTheDocument()
    expect(screen.queryByText('A real test task')).not.toBeInTheDocument()
  })
  it('hides edit actions from viewers while allowing task inspection', async () => {
    setup('Viewer')
    expect(
      screen.queryByRole('button', { name: 'New task' }),
    ).not.toBeInTheDocument()
    await userEvent.click(screen.getByText('A real test task'))
    expect(screen.getByLabelText('Title')).toBeDisabled()
    expect(
      screen.queryByRole('button', { name: 'Save changes' }),
    ).not.toBeInTheDocument()
  })
  it('supports a keyboard accessible status menu as a drag alternative', async () => {
    const change = setup()
    await userEvent.click(screen.getByText('A real test task'))
    await userEvent.selectOptions(
      screen.getByLabelText('Task status'),
      'InProgress',
    )
    expect(change).toHaveBeenCalledWith('/tasks/t/move', 'POST', {
      toStatus: 'InProgress',
      toIndex: 0,
    })
  })
  it('keeps the draft and offers explicit review when saving conflicts', async () => {
    const { ApiError } = await import('../shared/api')
    const change = vi
      .fn()
      .mockRejectedValue(
        new ApiError(409, 'version_conflict', 'Review the latest data.'),
      )
    setup('Owner', change)
    await userEvent.click(screen.getByText('A real test task'))
    await userEvent.click(screen.getByRole('button', { name: 'Save changes' }))
    expect(
      await screen.findByRole('button', {
        name: 'Reload latest task and review',
      }),
    ).toBeInTheDocument()
    expect(screen.getByLabelText('Title')).toHaveValue('A real test task')
    expect(change).toHaveBeenCalledTimes(1)
  })
  it('closes the drawer on the dialog cancel event', async () => {
    setup()
    await userEvent.click(screen.getByText('A real test task'))
    fireEvent(
      screen.getByRole('dialog'),
      new Event('cancel', { bubbles: true, cancelable: true }),
    )
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })
})
