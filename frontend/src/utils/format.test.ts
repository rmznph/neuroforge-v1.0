import { expect, test } from 'vitest'
import { formatBytes, formatNumber, formatSignal } from './format'

const plain = (text: string) => text.replace(/\s/g, ' ')

test('measured numbers stay readable whatever their size is', () => {
  const values = [null, 0, 0.05011, 0.0000182, 3e-9, 1234.5, 1.98e12, 3e298]
  expect(values.map((value) => plain(formatNumber(value)))).toEqual([
    '—',
    '0',
    '0,05011',
    '0,000018',
    '3E-9',
    '1 235',
    '1,98 трлн',
    '3E298',
  ])
})

test('signals of neurons are short and have no negative zero', () => {
  const values = [0.627, -0.001, -7.93, 14_420_000, -1.4e307]
  expect(values.map((value) => plain(formatSignal(value)))).toEqual([
    '0,63',
    '0,00',
    '−7,93',
    '14,4 млн',
    '-1,4E307',
  ])
})

test('file sizes have at most one digit after the comma', () => {
  expect([512, 6036, 1_500_000].map((size) => plain(formatBytes(size)))).toEqual([
    '512 Б',
    '5,9 КБ',
    '1,4 МБ',
  ])
})
