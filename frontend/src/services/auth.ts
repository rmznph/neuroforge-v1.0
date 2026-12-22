import { useSession } from '../stores/session'
import { sessionSchema, userSchema } from '../types/api'
import { request, requestVoid } from './api'

export async function login(body: { email: string; password: string }) {
  useSession.getState().signIn(await request(sessionSchema, '/auth/login', { method: 'POST', body }))
}

export async function register(body: { name: string; email: string; password: string }) {
  useSession
    .getState()
    .signIn(await request(sessionSchema, '/auth/register', { method: 'POST', body }))
}

export async function logout() {
  await requestVoid('/auth/logout', { method: 'POST' })
  useSession.getState().signOut()
}

export async function updateProfile(body: { name: string }) {
  useSession.getState().setUser(await request(userSchema, '/users/me', { method: 'PATCH', body }))
}
