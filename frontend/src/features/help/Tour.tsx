import { X } from 'lucide-react'
import { useEffect, useLayoutEffect, useRef, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { useSession } from '../../stores/session'
import { startTour, useHelp } from './help'
import { TOURS, type TourId } from './tours'

const MARGIN = 8
const EDGE = 16

// Accounts may share a browser, so the key has the user in it.
const seenKey = (userId: string, tour: TourId) => `neuroforge:tour:v1:${userId}:${tour}`

const find = (target: string) => {
  const element = document.querySelector<HTMLElement>(`[data-tour="${target}"]`)
  return element && element.getClientRects().length > 0 ? element : null
}

/** An offer on the first visit. It stands in the free place of the top strip. */
export function TourInvite({ tour, className }: { tour: TourId; className: string }) {
  const userId = useSession((state) => state.user?.id ?? '')
  const isRunning = useHelp((state) => state.tour !== null)
  const [isSeen, setIsSeen] = useState(
    () => localStorage.getItem(seenKey(userId, tour)) !== null,
  )
  if (isSeen || isRunning) return null
  const dismiss = () => {
    localStorage.setItem(seenKey(userId, tour), '1')
    setIsSeen(true)
  }
  return (
    <aside aria-label="Предложение помощи" className={`items-center gap-1.5 text-sm ${className}`}>
      <p className="mr-1.5 whitespace-nowrap text-ash">Вы здесь впервые?</p>
      <Button
        size="small"
        onClick={() => {
          dismiss()
          startTour(tour)
        }}
      >
        Показать, что где
      </Button>
      <Button size="small" variant="quiet" aria-label="Не нужно" title="Не нужно" onClick={dismiss}>
        <X size={16} aria-hidden />
      </Button>
    </aside>
  )
}

/** The side of the part where the card hides the least of it. */
function placeBeside(part: DOMRect, width: number, height: number) {
  const spots = [
    [part.left, part.bottom + EDGE],
    [part.left, part.top - height - EDGE],
    [part.right + EDGE, part.top],
    [part.left - width - EDGE, part.top],
  ].map(([x, y]) => {
    const left = Math.max(EDGE, Math.min(x!, innerWidth - width - EDGE))
    const top = Math.max(EDGE, Math.min(y!, innerHeight - height - EDGE))
    const across = Math.min(left + width, part.right) - Math.max(left, part.left)
    const down = Math.min(top + height, part.bottom) - Math.max(top, part.top)
    return { left, top, hidden: Math.max(across, 0) * Math.max(down, 0) }
  })
  return spots.reduce((best, spot) => (spot.hidden < best.hidden ? spot : best))
}

/** Shows the parts of the page one by one. The page keeps working under it. */
export function TourHost() {
  const tour = useHelp((state) => state.tour)
  return tour && <Steps key={tour} tour={tour} />
}

function Steps({ tour }: { tour: TourId }) {
  // Some parts are absent, for example buttons of a finished run.
  const [steps] = useState(() => TOURS[tour].filter(({ target }) => find(target)))
  const [index, setIndex] = useState(0)
  const [rect, setRect] = useState<DOMRect | null>(null)
  const card = useRef<HTMLDivElement>(null)
  const next = useRef<HTMLButtonElement>(null)
  const step = steps[index]
  const target = step?.target
  const close = () => useHelp.setState({ tour: null })

  useEffect(() => {
    if (!target) {
      close()
      return
    }
    const element = find(target)
    element?.scrollIntoView({ block: 'nearest' })
    const measure = () => setRect(find(target)?.getBoundingClientRect() ?? null)
    measure()
    window.addEventListener('resize', measure)
    window.addEventListener('scroll', measure, true)
    return () => {
      window.removeEventListener('resize', measure)
      window.removeEventListener('scroll', measure, true)
    }
  }, [target])

  const isShown = rect !== null
  useEffect(() => {
    if (isShown) next.current?.focus({ preventScroll: true })
  }, [target, isShown])

  useLayoutEffect(() => {
    const box = card.current
    if (!box || !rect) return
    const { left, top } = placeBeside(rect, box.offsetWidth, box.offsetHeight)
    box.style.left = `${left}px`
    box.style.top = `${top}px`
  }, [rect])

  if (!step || !rect) return null
  const isLast = index === steps.length - 1
  return (
    <div onKeyDown={(event) => event.key === 'Escape' && close()}>
      <div
        className="pointer-events-none fixed z-40 rounded-2xl border border-teal"
        style={{
          left: Math.max(rect.left - MARGIN, 4),
          top: Math.max(rect.top - MARGIN, 4),
          width: Math.min(rect.width + 2 * MARGIN, innerWidth - 8),
          height: Math.min(rect.height + 2 * MARGIN, innerHeight - 8),
          boxShadow: '0 0 0 200vmax rgb(4 6 15 / 0.7)',
        }}
      />
      <div
        ref={card}
        role="dialog"
        aria-label={step.title}
        className="panel fixed z-50 w-[min(21rem,calc(100vw-2rem))] p-5"
      >
        <div aria-live="polite">
          <h2 className="pr-8 text-lg font-semibold">{step.title}</h2>
          <p className="mt-1.5 text-ash">{step.text}</p>
        </div>
        <button
          type="button"
          aria-label="Закончить показ"
          onClick={close}
          className="absolute top-4 right-4 grid size-8 place-items-center rounded-lg text-ash hover:bg-raise hover:text-chalk"
        >
          <X size={18} aria-hidden />
        </button>
        <div className="mt-5 flex items-center gap-2">
          <span className="mr-auto text-sm text-ash tabular-nums">
            {index + 1} из {steps.length}
          </span>
          {index > 0 && (
            <Button size="small" variant="quiet" onClick={() => setIndex(index - 1)}>
              Назад
            </Button>
          )}
          <Button
            ref={next}
            size="small"
            onClick={() => (isLast ? close() : setIndex(index + 1))}
          >
            {isLast ? 'Понятно' : 'Дальше'}
          </Button>
        </div>
      </div>
    </div>
  )
}
