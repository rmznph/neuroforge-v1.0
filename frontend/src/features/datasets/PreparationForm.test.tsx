import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { Column, PreparationConfig, Profile } from '../../types/dataset'
import { PreparationForm } from './PreparationForm'

const column = (name: string, changes: Partial<Column> = {}): Column => ({
  name,
  kind: 'numeric',
  integer: false,
  missing: 0,
  unique: 50,
  top_values: [],
  statistics: null,
  ...changes,
})

const profile: Profile = {
  rows: 100,
  duplicates: 0,
  missing: 0,
  columns: [
    column('id', { kind: 'categorical', unique: 1000 }),
    column('size'),
    column('constant', { unique: 1 }),
    column('species', { kind: 'categorical', unique: 3 }),
  ],
  correlation: null,
}

let issues: unknown[] = []
const bodies: { url: string; body: PreparationConfig }[] = []

function renderForm() {
  vi.stubGlobal('fetch', (url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body)) as PreparationConfig
    bodies.push({ url, body })
    const answer = url.endsWith('/validate')
      ? { issues }
      : { id: 'x', status: 'processing', error: null, config: body, report: null, created_at: '' }
    return Promise.resolve(new Response(JSON.stringify(answer)))
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      <PreparationForm datasetId="d1" profile={profile} onPrepared={vi.fn()} />
    </QueryClientProvider>,
  )
}

const submitButton = () =>
  screen.getByRole<HTMLButtonElement>('button', { name: 'Подготовить данные' })

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  issues = []
  bodies.length = 0
})

test('sends sensible defaults', async () => {
  renderForm()
  await waitFor(() => expect(submitButton().disabled).toBe(false))
  fireEvent.click(submitButton())
  await waitFor(() => expect(bodies.at(-1)?.url).toContain('/preparations'))
  const config = bodies.at(-1)?.body
  expect(config).toMatchObject({ task: 'classification', target: 'species' })
  // Identifiers and constant columns are left out.
  expect(config?.features.map(({ name }) => name)).toEqual(['size'])
})

test('changing the target changes the task and the features', async () => {
  renderForm()
  fireEvent.change(screen.getByLabelText('Целевой столбец'), { target: { value: 'size' } })
  await waitFor(() => expect(submitButton().disabled).toBe(false))
  fireEvent.click(submitButton())
  await waitFor(() => expect(bodies.at(-1)?.url).toContain('/preparations'))
  const config = bodies.at(-1)?.body
  expect(config).toMatchObject({ task: 'regression', target: 'size' })
  expect(config?.features.map(({ name }) => name)).toEqual(['species'])
})

test('errors from the server block the preparation', async () => {
  issues = [{ severity: 'error', column: 'size', message: 'Плохой столбец' }]
  renderForm()
  expect(await screen.findByText('Плохой столбец')).toBeTruthy()
  expect(submitButton().disabled).toBe(true)
})

test('the training share is what remains and cannot be too small', () => {
  renderForm()
  fireEvent.change(screen.getByLabelText('Тестовая, %'), { target: { value: '80' } })
  expect(screen.getByText(/останется 5%/)).toBeTruthy()
  expect(submitButton().disabled).toBe(true)
})
