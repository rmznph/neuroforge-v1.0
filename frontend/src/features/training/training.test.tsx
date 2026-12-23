import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import type { Epoch, TrainingRun } from '../../types/training'
import { formatDuration } from '../../utils/format'
import { niceTicks } from '../../components/charts/axes'
import { RunForm } from './RunForm'
import { applyUpdate } from './useTrainingRun'

const network = { layers: [] }
const epoch = (number: number) => ({ epoch: number }) as Epoch
const run = (epochs_done: number) => ({ epochs_done }) as TrainingRun
const numbers = (epochs: Epoch[]) => epochs.map((item) => item.epoch)

test('new epochs are added to the known ones', () => {
  const first = applyUpdate(null, { run: run(2), epochs: [epoch(1), epoch(2)], network })
  const second = applyUpdate(first, { run: run(3), epochs: [epoch(3)], network: null })
  expect(numbers(second.epochs)).toEqual([1, 2, 3])
  expect([first.network, second.network]).toEqual([network, null])
  expect(applyUpdate(second, { run: run(3), epochs: [], network }).epochs).toBe(second.epochs)
})

test('a run resumed from a checkpoint replaces later epochs', () => {
  const live = { run: run(4), epochs: [1, 2, 3, 4].map(epoch), network }
  expect(numbers(applyUpdate(live, { run: run(2), epochs: [], network }).epochs)).toEqual([1, 2])
  const update = { run: run(5), epochs: [epoch(3), epoch(4), epoch(5)], network }
  expect(numbers(applyUpdate(live, update).epochs)).toEqual([1, 2, 3, 4, 5])
})

test('axis ticks are round and cover the range', () => {
  expect(niceTicks(0, 1)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
  expect(niceTicks(0.13, 0.87)).toEqual([0, 0.2, 0.4, 0.6, 0.8, 1])
  for (const [min, max] of [
    [3, 3],
    [0, 0],
    [1e-7, 3e-7],
    [2.5e11, 9e11],
  ] as const) {
    const ticks = niceTicks(min, max)
    expect(ticks[0]).toBeLessThanOrEqual(min)
    expect(ticks.at(-1)).toBeGreaterThanOrEqual(max)
    expect(ticks.length).toBeLessThan(9)
  }
})

test('durations are readable', () => {
  expect([0.2, 45, 60, 125, 3725].map(formatDuration)).toEqual([
    'меньше секунды',
    '45 с',
    '1 мин',
    '2 мин 5 с',
    '1 ч 2 мин',
  ])
})

const fetchMock = vi.fn()
beforeEach(() => vi.stubGlobal('fetch', fetchMock))
afterEach(() => vi.unstubAllGlobals())

test('the form does not send wrong numbers and explains a refusal', async () => {
  fetchMock.mockResolvedValue(
    new Response(JSON.stringify({ detail: 'В этой версии сети есть ошибки.' }), { status: 409 }),
  )
  render(
    <QueryClientProvider client={new QueryClient()}>
      <MemoryRouter>
        <RunForm
          modelId="m"
          task="classification"
          versions={[['3', '3']]}
          previous={undefined}
        />
      </MemoryRouter>
    </QueryClientProvider>,
  )
  const submit = screen.getByRole('button', { name: 'Начать обучение' })
  const rate = screen.getByLabelText('Скорость обучения')
  fireEvent.change(rate, { target: { value: 'быстро' } })
  fireEvent.click(submit)
  expect(fetchMock).not.toHaveBeenCalled()
  expect(document.activeElement).toBe(rate)

  fireEvent.change(rate, { target: { value: '0,05' } })
  fireEvent.click(submit)
  expect(await screen.findByText('В этой версии сети есть ошибки.')).toBeTruthy()
  const body = JSON.parse(fetchMock.mock.calls[0]![1].body)
  expect(body.version_number).toBe(3)
  expect(body.config.optimizer.learning_rate).toBe(0.05)
})
