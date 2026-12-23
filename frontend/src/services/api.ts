import type { z } from 'zod'
import { useSession } from '../stores/session'
import { sessionSchema } from '../types/api'

export class ApiError extends Error {
  /** HTTP status, or 0 when the server could not be reached. */
  readonly status: number
  /** Explanation from the server, if it sent one as text. */
  readonly detail: string | null

  constructor(status: number, detail: string | null = null) {
    super(`API error ${status}`)
    this.status = status
    this.detail = detail
  }
}

async function toError(response: Response): Promise<ApiError> {
  const body: unknown = await response.json().catch(() => null)
  const detail = body && typeof body === 'object' && 'detail' in body ? body.detail : null
  return new ApiError(response.status, typeof detail === 'string' ? detail : null)
}

/** A FormData body is sent as is, anything else as JSON. */
type Options = { method?: string; body?: unknown }

async function send(path: string, { method = 'GET', body }: Options): Promise<Response> {
  const token = useSession.getState().accessToken
  const headers: Record<string, string> = {}
  if (token) headers.Authorization = `Bearer ${token}`
  const isForm = body instanceof FormData
  if (body !== undefined && !isForm) headers['Content-Type'] = 'application/json'
  try {
    return await fetch(`/api/v1${path}`, {
      method,
      headers,
      body: isForm || body === undefined ? body : JSON.stringify(body),
    })
  } catch {
    throw new ApiError(0)
  }
}

async function refresh(): Promise<void> {
  const response = await send('/auth/refresh', { method: 'POST' })
  if (response.status === 401) {
    useSession.getState().signOut()
  }
  if (!response.ok) throw new ApiError(response.status)
  useSession.getState().signIn(sessionSchema.parse(await response.json()))
}

let pendingRefresh: Promise<void> | null = null

/**
 * Get a new access token. A refresh token works once, so parallel requests share
 * one call, and browser tabs take turns through a lock.
 */
export function refreshSession(): Promise<void> {
  pendingRefresh ??= Promise.resolve(
    navigator.locks ? navigator.locks.request('session-refresh', refresh) : refresh(),
  ).finally(() => {
    pendingRefresh = null
  })
  return pendingRefresh
}

async function requestOk(path: string, options: Options = {}): Promise<Response> {
  const token = useSession.getState().accessToken
  let response = await send(path, options)
  if (response.status === 401 && token) {
    // Another request may have refreshed the token while this one was in flight.
    if (useSession.getState().accessToken === token) await refreshSession()
    response = await send(path, options)
  }
  if (!response.ok) throw await toError(response)
  return response
}

export async function request<T>(
  schema: z.ZodType<T>,
  path: string,
  options?: Options,
): Promise<T> {
  const response = await requestOk(path, options)
  return schema.parse(await response.json())
}

export async function requestVoid(path: string, options?: Options): Promise<void> {
  await requestOk(path, options)
}

export async function requestBlob(path: string): Promise<Blob> {
  return (await requestOk(path)).blob()
}

/** Text for the user. `messages` overrides the wording for expected statuses. */
export function describeError(error: unknown, messages: Record<number, string> = {}): string {
  if (error instanceof ApiError) {
    const message = messages[error.status]
    if (message) return message
    if (error.status === 0) return 'Нет связи с сервером. Проверьте, что он запущен.'
    if (error.status === 401) return 'Сессия истекла. Войдите снова.'
    if (error.status === 422) return 'Сервер не принял данные. Проверьте поля формы.'
  }
  return 'На сервере произошла ошибка. Попробуйте ещё раз.'
}

/** The same, but a refusal is explained by the server in words for the user. */
export function describeRefusal(error: unknown, messages?: Record<number, string>): string {
  if (error instanceof ApiError && error.status === 409 && error.detail) return error.detail
  return describeError(error, messages)
}
