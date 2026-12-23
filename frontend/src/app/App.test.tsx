import { cleanup, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { useSession } from '../stores/session'
import { App } from './App'

const user = { id: 'u1', email: 'ada@example.com', name: 'Ada', created_at: '2026-01-01T00:00:00Z' }
const session = (token: string) => ({ access_token: token, user })
const project = {
  id: 'p1',
  name: 'Ирисы',
  description: '',
  created_at: '2026-01-01T00:00:00Z',
  updated_at: '2026-01-01T00:00:00Z',
}

const dataset = {
  id: 'd1',
  project_id: 'p1',
  name: 'Ирисы',
  created_at: '2026-01-01T00:00:00Z',
  version: {
    number: 1,
    status: 'processing',
    error: null,
    filename: 'Ирисы.csv',
    format: 'csv',
    size_bytes: 10,
    row_count: null,
    column_count: null,
  },
}

type Handler = (init: RequestInit) => [status: number, body?: unknown]
let routes: Record<string, Handler>
const fetchMock = vi.fn((url: string, init: RequestInit) => {
  const handler = routes[`${init.method} ${url.replace('/api/v1', '')}`]
  if (!handler) return Promise.reject(new Error(`Unexpected request: ${init.method} ${url}`))
  const [status, body] = handler(init)
  return Promise.resolve(new Response(body ? JSON.stringify(body) : null, { status }))
})
const calls = (path: string) => fetchMock.mock.calls.filter(([url]) => url.endsWith(path)).length

beforeEach(() => {
  window.history.replaceState(null, '', '/')
  useSession.setState({ status: 'loading', user: null, accessToken: null })
  vi.stubGlobal('fetch', fetchMock)
  // jsdom has no screen. A narrow one keeps the drawing beside the form out of the tests.
  vi.stubGlobal('matchMedia', () => ({ matches: false }))
})

afterEach(() => {
  cleanup()
  fetchMock.mockClear()
  vi.unstubAllGlobals()
})

test('guest signs in and sees the projects', async () => {
  routes = {
    'POST /auth/refresh': () => [401],
    'POST /auth/login': () => [200, session('t1')],
    'GET /projects': () => [200, [project]],
  }
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Почта'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'correct horse' } })
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
  expect(await screen.findByText('Ирисы')).toBeTruthy()
})

test('wrong password is explained', async () => {
  routes = { 'POST /auth/refresh': () => [401], 'POST /auth/login': () => [401] }
  render(<App />)
  fireEvent.change(await screen.findByLabelText('Почта'), { target: { value: user.email } })
  fireEvent.change(screen.getByLabelText('Пароль'), { target: { value: 'wrong' } })
  fireEvent.click(screen.getByRole('button', { name: 'Войти' }))
  expect(await screen.findByText('Неверная почта или пароль.')).toBeTruthy()
})

test('expired access token is refreshed and the request repeated', async () => {
  let refreshes = 0
  routes = {
    'POST /auth/refresh': () => [200, session(`t${++refreshes}`)],
    'GET /projects': ({ headers }) =>
      (headers as Record<string, string>).Authorization === 'Bearer t2' ? [200, [project]] : [401],
  }
  render(<App />)
  expect(await screen.findByText('Ирисы')).toBeTruthy()
  expect(calls('/auth/refresh')).toBe(2)
})

test('user is signed out when the session cannot be refreshed', async () => {
  let refreshes = 0
  routes = {
    'POST /auth/refresh': () => (refreshes++ === 0 ? [200, session('t1')] : [401]),
    'GET /projects': () => [401],
  }
  render(<App />)
  expect(await screen.findByRole('heading', { name: 'Вход' })).toBeTruthy()
})

test('unreachable server offers a retry instead of the login form', async () => {
  routes = {}
  render(<App />)
  expect(await screen.findByRole('button', { name: 'Повторить' })).toBeTruthy()
})

test('profile confirms that the name was saved until it is changed again', async () => {
  window.history.replaceState(null, '', '/profile')
  routes = {
    'POST /auth/refresh': () => [200, session('t1')],
    'PATCH /users/me': () => [200, { ...user, name: 'Lovelace' }],
  }
  render(<App />)
  const name = await screen.findByLabelText('Имя')
  fireEvent.change(name, { target: { value: 'Lovelace' } })
  fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }))
  expect(await screen.findByText('Сохранено')).toBeTruthy()
  expect(screen.getByRole('link', { name: 'Lovelace' })).toBeTruthy()

  fireEvent.change(name, { target: { value: 'Ada' } })
  expect(screen.queryByText('Сохранено')).toBeNull()
})

test('a newcomer starts with the sample', async () => {
  let projects: unknown[] = []
  let uploads = 0
  routes = {
    'POST /auth/refresh': () => [200, session('t1')],
    'GET /projects': () => [200, projects],
    'GET /projects/p1': () => [200, project],
    'POST /projects': () => {
      projects = [project]
      return [201, project]
    },
    'POST /datasets': () => {
      uploads += 1
      return [201, dataset]
    },
  }
  vi.stubGlobal('fetch', (url: string, init?: RequestInit) =>
    url === '/samples/irises.csv'
      ? Promise.resolve(new Response('длина;вид'))
      : fetchMock(url, init!),
  )
  render(<App />)
  fireEvent.click(await screen.findByRole('button', { name: 'Начать с примера' }))
  expect(await screen.findByRole('heading', { name: 'Ирисы' })).toBeTruthy()
  expect(uploads).toBe(1)
  // Sections of the project appear in the menu.
  expect(screen.getAllByRole('link', { name: 'Эксперименты' })[0]?.getAttribute('href')).toBe(
    '/projects/p1/experiments',
  )
})
