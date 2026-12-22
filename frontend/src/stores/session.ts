import { create } from 'zustand'
import type { Session, User } from '../types/api'

type SessionState = {
  /** 'loading' until the first attempt to restore the session is finished. */
  status: 'loading' | 'guest' | 'user'
  user: User | null
  /** Kept in memory only. The refresh token is an HttpOnly cookie. */
  accessToken: string | null
  signIn: (session: Session) => void
  signOut: () => void
  setUser: (user: User) => void
}

export const useSession = create<SessionState>((set) => ({
  status: 'loading',
  user: null,
  accessToken: null,
  signIn: (session) =>
    set({ status: 'user', user: session.user, accessToken: session.access_token }),
  signOut: () => set({ status: 'guest', user: null, accessToken: null }),
  setUser: (user) => set({ user }),
}))
