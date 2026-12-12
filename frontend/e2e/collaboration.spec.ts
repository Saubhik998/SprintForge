import { test, expect, type Page } from '@playwright/test'
import { randomUUID } from 'node:crypto'
import { mkdir } from 'node:fs/promises'
import AxeBuilder from '@axe-core/playwright'

async function register(page: Page, name: string, email: string) {
  await page.goto('/login')
  await page
    .getByRole('button', { name: 'Create an account', exact: true })
    .click()
  await page.getByLabel('Your name').fill(name)
  await page.getByLabel('Email address').fill(email)
  await page
    .getByLabel('Password', { exact: true })
    .fill('Browser-test-password-12345')
  await page
    .getByRole('button', { name: 'Create account', exact: true })
    .click()
  await expect(
    page.getByRole('heading', { name: 'Good work happens together.' }),
  ).toBeVisible()
}
async function createTask(
  page: Page,
  title: string,
  assignee?: string,
  sprint?: string,
) {
  await page.getByRole('button', { name: 'New task', exact: true }).click()
  const dialog = page.getByRole('dialog')
  await dialog.getByLabel('Title', { exact: true }).fill(title)
  if (assignee)
    await dialog
      .getByLabel('Assignee', { exact: true })
      .selectOption({ label: assignee })
  if (sprint)
    await dialog
      .getByLabel('Sprint', { exact: true })
      .selectOption({ label: `${sprint} · Planned` })
  await dialog.getByRole('button', { name: 'Create task', exact: true }).click()
  await expect(dialog).not.toBeVisible()
  await expect(
    page.getByRole('button', { name: title, exact: true }),
  ).toBeVisible()
}
test('two accounts collaborate live, persist changes, complete a sprint, and revoke access', async ({
  browser,
  baseURL,
}) => {
  const run = randomUUID().slice(0, 8),
    ownerContext = await browser.newContext({ baseURL }),
    teammateContext = await browser.newContext({ baseURL })
  const alice = await ownerContext.newPage(),
    bob = await teammateContext.newPage()
  const aliceEmail = `alice-${run}@example.test`,
    bobEmail = `bob-${run}@example.test`
  await register(alice, 'Alice Morgan', aliceEmail)
  await register(bob, 'Bob Chen', bobEmail)
  await alice
    .getByRole('button', { name: 'Create workspace', exact: true })
    .click()
  await alice.getByLabel('Workspace name').fill('Website Launch')
  await alice
    .getByRole('dialog')
    .getByRole('button', { name: 'Create workspace', exact: true })
    .click()
  await expect(
    alice.getByRole('heading', { name: 'Project board.' }),
  ).toBeVisible()
  const boardURL = alice.url()
  await expect(
    alice.getByRole('status').filter({ hasText: 'Live updates' }),
  ).toBeVisible()
  await alice.getByRole('link', { name: 'Members', exact: true }).click()
  await alice.getByRole('button', { name: 'Invite teammate' }).click()
  await alice.getByLabel('Teammate’s email').fill(bobEmail)
  await alice
    .getByRole('button', { name: 'Create invitation', exact: true })
    .click()
  const invitation = await alice
    .getByLabel('Private invitation link')
    .inputValue()
  await alice.getByRole('button', { name: 'Close dialog' }).click()
  await bob.goto(invitation)
  await expect(bob).toHaveURL(/\/join$/)
  await bob.getByRole('button', { name: 'Accept invitation' }).click()
  await expect(
    bob.getByRole('heading', { name: 'Project board.' }),
  ).toBeVisible()
  await expect(
    bob.getByRole('status').filter({ hasText: 'Live updates' }),
  ).toBeVisible()
  await alice.getByRole('link', { name: 'Sprints', exact: true }).click()
  await alice.getByRole('button', { name: 'Plan sprint', exact: true }).click()
  await alice.getByLabel('Sprint name').fill('Launch essentials')
  await alice.getByLabel('Starts', { exact: true }).fill('2026-12-14')
  await alice.getByLabel('Ends', { exact: true }).fill('2026-12-28')
  await alice
    .getByRole('button', { name: 'Create sprint', exact: true })
    .click()
  await expect(alice.getByRole('dialog')).not.toBeVisible()
  await alice.getByRole('link', { name: 'Board', exact: true }).click()
  await createTask(
    alice,
    'Design the launch experience',
    'Bob Chen',
    'Launch essentials',
  )
  await createTask(
    alice,
    'Build accessible navigation',
    undefined,
    'Launch essentials',
  )
  await createTask(
    alice,
    'Review the release checklist',
    undefined,
    'Launch essentials',
  )
  await expect(
    bob.getByRole('button', {
      name: 'Design the launch experience',
      exact: true,
    }),
  ).toBeVisible()
  await bob
    .getByRole('button', { name: 'Design the launch experience', exact: true })
    .click()
  await bob.getByLabel('Task status').selectOption('InProgress')
  await bob
    .getByLabel('Comment as Bob Chen')
    .fill('The first pass is ready. Let’s review the flow together.')
  await bob.getByRole('button', { name: 'Post comment', exact: true }).click()
  await expect(
    bob.getByText('The first pass is ready. Let’s review the flow together.', {
      exact: true,
    }),
  ).toBeVisible()
  await bob.getByRole('button', { name: 'Close dialog' }).click()
  await expect(
    alice.locator('[data-status="InProgress"] .task-title'),
  ).toHaveText('Design the launch experience')
  await alice
    .getByRole('button', { name: 'Design the launch experience', exact: true })
    .click()
  await expect(
    alice.getByText(
      'The first pass is ready. Let’s review the flow together.',
      { exact: true },
    ),
  ).toBeVisible()
  await alice.getByRole('button', { name: 'Close dialog' }).click()
  await alice.reload()
  await expect(
    alice.locator('[data-status="InProgress"] .task-title'),
  ).toHaveText('Design the launch experience')
  const grip = await alice
    .getByRole('button', { name: 'Drag SF-2', exact: true })
    .boundingBox()
  const destination = await alice.locator('[data-status="Todo"]').boundingBox()
  if (!grip || !destination)
    throw new Error('Drag source or destination is missing.')
  await alice.mouse.move(grip.x + grip.width / 2, grip.y + grip.height / 2)
  await alice.mouse.down()
  await alice.mouse.move(grip.x + 15, grip.y + 10, { steps: 3 })
  await expect(alice.locator('.task-card.dragging')).toBeVisible()
  await alice.mouse.move(destination.x + 90, destination.y + 150, { steps: 20 })
  await alice.mouse.up()
  await expect(bob.locator('[data-status="Todo"] .task-title')).toHaveText(
    'Build accessible navigation',
  )
  await alice.getByRole('link', { name: 'Members', exact: true }).click()
  await alice.getByLabel('Role for Bob Chen').selectOption('Viewer')
  await expect(bob.locator('.connection')).toHaveText(/Reconnecting|Offline/, {
    timeout: 20000,
  })
  await alice.getByRole('link', { name: 'Board', exact: true }).click()
  await alice
    .getByRole('button', { name: 'Review the release checklist', exact: true })
    .click()
  await alice.getByLabel('Task status').selectOption('Review')
  await expect(alice.getByLabel('Task status')).toHaveValue('Review')
  await alice.getByRole('button', { name: 'Close dialog' }).click()
  await expect(bob.locator('.connection')).toHaveText('Live updates', {
    timeout: 30000,
  })
  await expect(bob.locator('[data-status="Review"] .task-title')).toHaveText(
    'Review the release checklist',
  )
  await alice.getByRole('link', { name: 'Members', exact: true }).click()
  await alice.getByLabel('Role for Bob Chen').selectOption('Member')
  await alice.getByRole('link', { name: 'Board', exact: true }).click()
  await expect(bob.locator('.profile small')).toHaveText('Member')
  await expect(bob.locator('.connection')).toHaveText('Live updates', {
    timeout: 30000,
  })
  const accessibility = await new AxeBuilder({ page: alice })
    .withTags(['wcag2a', 'wcag2aa', 'wcag21aa'])
    .analyze()
  expect(accessibility.violations).toEqual([])
  await mkdir('../docs/screenshots', { recursive: true })
  await alice.screenshot({
    path: '../docs/screenshots/board-desktop.png',
    fullPage: true,
  })
  await alice.setViewportSize({ width: 360, height: 800 })
  await expect(
    alice.getByRole('button', { name: 'New task', exact: true }),
  ).toBeVisible()
  await expect(alice.locator('.sidebar')).not.toBeInViewport()
  await expect
    .poll(() =>
      alice.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true)
  await alice.screenshot({
    path: '../docs/screenshots/board-mobile.png',
    fullPage: true,
    animations: 'disabled',
  })
  await alice.getByRole('button', { name: 'Open navigation' }).click()
  await alice.getByRole('link', { name: 'Board', exact: true }).click()
  await expect(alice.locator('.sidebar')).not.toBeInViewport()
  await alice.setViewportSize({ width: 1440, height: 960 })
  await alice.getByRole('link', { name: 'Sprints', exact: true }).click()
  await alice.getByRole('button', { name: 'Start sprint', exact: true }).click()
  await expect(
    alice.getByRole('button', { name: 'Complete sprint', exact: true }),
  ).toBeVisible()
  await bob
    .getByRole('button', { name: 'Design the launch experience', exact: true })
    .click()
  await bob.getByLabel('Task status').selectOption('Done')
  await expect(bob.getByLabel('Task status')).toHaveValue('Done')
  await bob.getByRole('button', { name: 'Close dialog' }).click()
  await expect(
    alice.getByText('1 of 3 tasks completed', { exact: true }),
  ).toBeVisible()
  await alice
    .getByRole('button', { name: 'Complete sprint', exact: true })
    .click()
  await alice.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(
    alice.getByText('1 of 3 tasks completed at completion', { exact: true }),
  ).toBeVisible()
  await alice.getByRole('link', { name: 'Overview', exact: true }).click()
  await expect(
    alice.getByRole('heading', { name: 'Completed sprint history' }),
  ).toBeVisible()
  await alice.screenshot({
    path: '../docs/screenshots/overview-desktop.png',
    fullPage: true,
  })
  await bob.getByRole('link', { name: /Inbox/ }).click()
  await expect(
    bob.getByText('A task has your name on it.', { exact: true }),
  ).toBeVisible()
  await bob.getByRole('button', { name: 'Mark all read' }).click()
  await expect(
    bob.getByRole('button', { name: 'Mark all read' }),
  ).toBeDisabled()
  await alice.getByRole('link', { name: 'Members', exact: true }).click()
  await alice.getByRole('button', { name: 'Remove Bob Chen' }).click()
  await alice.getByRole('button', { name: 'Confirm', exact: true }).click()
  await expect(alice.getByText('Bob Chen', { exact: true })).not.toBeVisible()
  await bob.goto(boardURL)
  await expect(
    bob.getByRole('heading', { name: 'Workspace unavailable' }),
  ).toBeVisible()
  await alice.getByRole('button', { name: 'Sign out' }).click()
  await expect(
    alice.getByRole('heading', { name: 'Welcome back.' }),
  ).toBeVisible()
  await alice.getByLabel('Email address').fill(aliceEmail)
  await alice
    .getByLabel('Password', { exact: true })
    .fill('Browser-test-password-12345')
  await alice.getByRole('button', { name: 'Sign in', exact: true }).click()
  await alice.getByRole('link', { name: /Website Launch/ }).click()
  await expect(
    alice.getByRole('button', {
      name: 'Design the launch experience',
      exact: true,
    }),
  ).toBeVisible()
  await ownerContext.close()
  await teammateContext.close()
})

test('registration layout works at mobile, tablet, and desktop widths with keyboard focus', async ({
  page,
}) => {
  await page.goto('/login')
  for (const width of [360, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 })
    await expect(
      page.getByRole('button', { name: 'Sign in', exact: true }),
    ).toBeVisible()
    expect(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    ).toBe(true)
  }
  await page.getByLabel('Email address').focus()
  await page.keyboard.press('Tab')
  await expect(page.getByLabel('Password', { exact: true })).toBeFocused()
  await page.getByLabel('Email address').fill('test@example.test')
  await page.getByLabel('Password', { exact: true }).fill('short')
  await page.getByRole('button', { name: 'Sign in', exact: true }).click()
  await expect(page.getByText('Use at least 12 characters.')).toBeVisible()
})
