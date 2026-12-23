import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { ModelFeature, SavedModel } from '../../types/registry'
import { FilePrediction } from './FilePrediction'
import { initialValues, PredictionForm, readValues } from './PredictionForm'

const features: ModelFeature[] = [
  { kind: 'numeric', name: 'size', fill: 12.34567 },
  { kind: 'numeric', name: 'price', fill: null },
  { kind: 'categorical', name: 'city', fill: null, categories: ['Омск', 'Уфа'] },
]
const model = {
  id: 'm1',
  task: 'classification',
  transform: { features, target: { name: 'bought', classes: ['да', 'нет'] } },
} as unknown as SavedModel

const requests: { url: string; body: unknown }[] = []

function show(page: 'row' | 'file', answer: unknown) {
  vi.stubGlobal('fetch', (url: string, { body }: RequestInit) => {
    requests.push({ url, body: typeof body === 'string' ? JSON.parse(body) : body })
    return Promise.resolve(new Response(JSON.stringify(answer)))
  })
  render(
    <QueryClientProvider client={new QueryClient()}>
      {page === 'row' ? <PredictionForm model={model} /> : <FilePrediction model={model} />}
    </QueryClientProvider>,
  )
}

afterEach(() => {
  cleanup()
  vi.unstubAllGlobals()
  requests.length = 0
})

test('typical values are filled in and numbers are read in the Russian way', () => {
  const values = initialValues(features)
  expect(values).toEqual({ size: '12,35', price: '', city: 'Омск' })
  expect(readValues(features, values).errors).toEqual({ price: 'Заполните это поле' })
  // A cleared field with a filler is sent as a missing value.
  expect(readValues(features, { size: ' ', price: '1 000,5', city: 'Уфа' })).toEqual({
    row: { size: null, price: 1000.5, city: 'Уфа' },
    errors: {},
  })
  expect(readValues(features, { ...values, price: 'много' }).errors).toEqual({
    price: 'Введите число',
  })
})

test('one object gets an answer with probabilities', async () => {
  show('row', {
    predictions: [{ class: 'нет', confidence: 0.9, probabilities: { да: 0.1, нет: 0.9 } }],
    warnings: ['Осторожно'],
    inference_time_ms: 1.5,
  })
  fireEvent.click(screen.getByRole('button', { name: 'Получить ответ' }))
  await screen.findByText('Заполните это поле')
  expect(requests).toEqual([])

  fireEvent.change(screen.getByLabelText('price'), { target: { value: '7,5' } })
  fireEvent.click(screen.getByRole('button', { name: 'Получить ответ' }))
  await screen.findByText('Осторожно')
  expect(requests).toEqual([
    {
      url: '/api/v1/inference/m1',
      body: { rows: [{ size: 12.35, price: 7.5, city: 'Омск' }] },
    },
  ])
  const shares = screen.getByRole('list', { name: 'Вероятности классов' })
  expect([...shares.children].map((item) => item.textContent)).toEqual([
    'нет90\u00a0%',
    'да10\u00a0%',
  ])

  // The answer disappears as soon as it is out of date.
  fireEvent.change(screen.getByLabelText('price'), { target: { value: '8' } })
  expect(screen.queryByText('Осторожно')).toBeNull()
})

test('a file shows answers first and the quality', async () => {
  show('file', {
    rows: 2,
    failed: 1,
    warnings: [],
    metrics: { accuracy: 0.5 },
    columns: ['size', 'Ответ сети', 'Почему нет ответа'],
    preview: [
      [2020, 'да', null],
      [null, null, 'Нет числа'],
    ],
    csv: 'size;Ответ сети',
    inference_time_ms: 3,
  })
  fireEvent.change(screen.getByLabelText('Файл с новыми данными'), {
    target: { files: [new File(['size\n1'], 'new.csv')] },
  })
  await screen.findByText(/Без ответа осталось: 1/)
  expect(screen.getAllByRole('columnheader').map((cell) => cell.textContent)).toEqual([
    'Ответ сети',
    'Почему нет ответа',
    'size',
  ])
  expect(screen.getAllByRole('row')[1]!.textContent).toBe('да2020')
  expect(screen.getByText('Точность').nextSibling?.textContent).toBe('50\u00a0%')
  expect(screen.getByRole('button', { name: 'Скачать результат' })).toBeTruthy()
})
