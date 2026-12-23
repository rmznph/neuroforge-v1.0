import { useEffect, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react'

const DELAY = 350
const GAP = 8
/** When a tip has just been closed, the next one opens at once: the user is reading them. */
let closedAt = 0

type Side = 'below' | 'right'

/**
 * A note next to an element. It opens on hover and when the keyboard comes to the element,
 * `toggle` opens it by a click as well.
 * Spread `trigger` on the element and render `tip` after it.
 */
export function useTip(content: ReactNode, side: Side = 'below') {
  const id = useId()
  const anchor = useRef<HTMLElement | null>(null)
  const box = useRef<HTMLDivElement>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>(undefined)
  const [state, setState] = useState<'closed' | 'open' | 'instant'>('closed')
  const isOpen = state !== 'closed'

  const open = (delay = 0) => {
    clearTimeout(timer.current)
    if (isOpen) return
    if (Date.now() - closedAt < 400) setState('instant')
    else timer.current = setTimeout(() => setState('open'), delay)
  }
  const close = () => {
    clearTimeout(timer.current)
    if (isOpen) closedAt = Date.now()
    setState('closed')
  }
  useEffect(() => () => clearTimeout(timer.current), [])

  useEffect(() => {
    if (!isOpen) return
    const onKey = (event: KeyboardEvent) => event.key === 'Escape' && setState('closed')
    const onScroll = () => setState('closed')
    window.addEventListener('keydown', onKey)
    window.addEventListener('scroll', onScroll, true)
    return () => {
      window.removeEventListener('keydown', onKey)
      window.removeEventListener('scroll', onScroll, true)
    }
  }, [isOpen])

  useLayoutEffect(() => {
    const [element, tip] = [anchor.current, box.current]
    if (!isOpen || !element || !tip) return
    // The top layer keeps the note above everything and never cuts it.
    tip.showPopover?.()
    const from = element.getBoundingClientRect()
    const { offsetWidth: width, offsetHeight: height } = tip
    const clamp = (value: number, limit: number) => Math.max(GAP, Math.min(value, limit - GAP))
    if (side === 'right') {
      tip.style.left = `${from.right + GAP}px`
      tip.style.top = `${clamp(from.top + from.height / 2 - height / 2, innerHeight - height)}px`
      tip.style.transformOrigin = 'left center'
      return
    }
    const isAbove = from.bottom + GAP + height > innerHeight && from.top > height + GAP
    tip.style.left = `${clamp(from.left + from.width / 2 - width / 2, innerWidth - width)}px`
    tip.style.top = `${isAbove ? from.top - GAP - height : from.bottom + GAP}px`
    tip.style.transformOrigin = isAbove ? 'center bottom' : 'center top'
  }, [isOpen, side])

  const setAnchor = (element: HTMLElement | null) => {
    anchor.current = element
  }
  return {
    isOpen,
    toggle: () => (isOpen ? close() : open()),
    trigger: {
      ref: setAnchor,
      'aria-describedby': isOpen ? id : undefined,
      onPointerEnter: (event: React.PointerEvent) => event.pointerType === 'mouse' && open(DELAY),
      onPointerLeave: close,
      onFocus: (event: React.FocusEvent) =>
        event.currentTarget.matches(':focus-visible') && open(DELAY),
      onBlur: close,
    },
    tip: isOpen && (
      <div
        ref={box}
        id={id}
        role="tooltip"
        popover="manual"
        data-instant={state === 'instant' ? '' : undefined}
        className="pop pointer-events-none fixed inset-auto m-0 w-max max-w-72 rounded-lg border border-seam bg-raise px-3 py-2 text-left text-sm leading-snug font-normal text-chalk shadow-panel"
      >
        {content}
      </div>
    ),
  }
}
