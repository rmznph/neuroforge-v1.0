import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, expect, test, vi } from 'vitest'
import type { ModelFeature, SavedModel } from '../../types/registry'
import { FilePrediction } from './FilePrediction'
import { Playground } from './Playground'
import { initialValues, readValues, sliderLimits } from './values'

// The canvas needs the sizes of elements, which jsdom does not know.
vi.mock('../network/NetworkCanvas', () => ({ NetworkCanvas: () => null }))

const features: ModelFeature[] = [
  { kind: 'numeric', name: 'size', fill: 12.34567, low: 4.3, high: 19.95, outputs: ['size'] },
  { kind: 'numeric', name: 'price', fill: null, outputs: ['price'] },
  {
    kind: 'categorical',
    name: 'city',
    fill: null,
    categories: ['Омск', 'Уфа'],
    outputs: ['city=Омск', 'city=Уфа'],
  },
]
const model = {
  id: 'm1',
  task: 'classification',
  architecture: { nodes: [], edges: [] },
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
      {page === 'row' ? <Playground model={model} /> : <FilePrediction model={model} />}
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

test('the answer follows the values', async () => {
  show('row', {
    predictions: [{ class: 'нет', confidence: 0.9, probabilities: { да: 0.1, нет: 0.9 } }],
    warnings: ['Осторожно'],
    inference_time_ms: 1.5,
  })
  // Nothing is asked until every needed field is filled in.
  expect(screen.getByText('Заполните это поле')).toBeTruthy()
  fireEvent.change(screen.getByLabelText('price'), { target: { value: '7,5' } })
  await screen.findByText('Осторожно')
  expect(requests).toEqual([
    {
      url: '/api/v1/inference/m1',
      body: { rows: [{ size: 12.35, price: 7.5, city: 'Омск' }], trace: true },
    },
  ])
  const shares = screen.getByRole('list', { name: 'Вероятности классов' })
  expect([...shares.children].map((item) => item.textContent)).toEqual([
    'да10\u00a0%',
    'нет90\u00a0%',
  ])

  // The answer disappears as soon as it does not belong to the values.
  fireEvent.change(screen.getByLabelText('price'), { target: { value: 'много' } })
  expect(screen.queryByText('Осторожно')).toBeNull()
})

test('a slider covers the known values and warns about others', () => {
  show('row', { predictions: [{ class: 'да' }], warnings: [], inference_time_ms: 1 })
  const slider = screen.getByRole('slider', { name: 'size, ползунок' })
  expect([slider.getAttribute('min'), slider.getAttribute('max')]).toEqual(['4.3', '20'])
  fireEvent.change(slider, { target: { value: '15.5' } })
  expect(screen.getByLabelText<HTMLInputElement>('size').value).toBe('15,5')
  expect(screen.queryByText(/В обучающих данных было/)).toBeNull()
  fireEvent.change(screen.getByLabelText('size'), { target: { value: '100' } })
  expect(screen.getByText(/В обучающих данных было от 4,3 до 19,95/)).toBeTruthy()
})

test('limits of a slider are round and keep every value inside', () => {
  expect(sliderLimits(0.1, 2.5)).toEqual({ step: 0.01, min: 0.1, max: 2.5 })
  expect(sliderLimits(1032, 98765)).toEqual({ step: 1000, min: 1000, max: 99000 })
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
