import { useCallback, useEffect, useRef } from 'react'
import { useBlocker } from 'react-router'
import { confirm } from '../components/ui/Confirm'

/**
 * Ask before leaving the page while `isDirty`.
 * Returns a function that lets the next navigation through without asking.
 */
export function useLeaveGuard(isDirty: boolean, title: string, text: string): () => void {
  const isAllowed = useRef(false)
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      isDirty && !isAllowed.current && currentLocation.pathname !== nextLocation.pathname,
  )

  const isBlocked = blocker.state === 'blocked'
  const latest = useRef(blocker)
  useEffect(() => {
    latest.current = blocker
  })
  useEffect(() => {
    if (!isBlocked) return
    void confirm({ title, text, action: 'Уйти без сохранения' }).then((isAgreed) => {
      if (isAgreed) latest.current.proceed?.()
      else latest.current.reset?.()
    })
  }, [isBlocked, title, text])

  useEffect(() => {
    if (!isDirty) return
    const warn = (event: BeforeUnloadEvent) => event.preventDefault()
    window.addEventListener('beforeunload', warn)
    return () => window.removeEventListener('beforeunload', warn)
  }, [isDirty])

  return useCallback(() => {
    isAllowed.current = true
  }, [])
}
