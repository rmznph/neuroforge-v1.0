import {
  ArrowRight,
  BrainCircuit,
  Check,
  Database,
  Dumbbell,
  SlidersHorizontal,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import type { ReactNode } from 'react'
import { Link } from 'react-router'
import { buttonClass } from '../../components/ui/Button'
import { projectPath, type ProjectState, type Step } from './path'

const ICONS: Record<Step['id'], LucideIcon> = {
  data: Database,
  preparation: SlidersHorizontal,
  model: Workflow,
  training: Dumbbell,
  answers: BrainCircuit,
}

type Props = { projectId: string; state: ProjectState; children?: ReactNode }

/** The project as a chain of neurons: lit ones are done, the outlined one is next. */
export function ProjectPath({ projectId, state, children }: Props) {
  const { steps, next, advice } = projectPath(projectId, state)
  return (
    <section aria-label="Путь проекта" className="rounded-2xl border border-seam/60 bg-ink p-6 sm:p-8">
      <ol className="grid gap-y-6 sm:grid-cols-5">
        {steps.map(({ id, name, note, to, isDone }, index) => {
          const Icon = ICONS[id]
          const isNext = id === next
          const look = isDone
            ? 'border-teal bg-[color-mix(in_oklab,var(--color-teal)_16%,var(--color-ink))] text-teal'
            : isNext
              ? 'border-teal bg-ink text-chalk outline outline-offset-4 outline-teal/40'
              : 'border-seam bg-ink text-ash'
          return (
            <li key={id} className="relative">
              {index < steps.length - 1 && (
                <span
                  aria-hidden
                  className={`absolute top-6 left-6 h-[calc(100%+1.5rem)] w-0.5 -translate-x-1/2 sm:left-1/2 sm:h-0.5 sm:w-full sm:translate-x-0 ${isDone ? 'bg-teal' : 'bg-seam'}`}
                />
              )}
              <Link
                to={to}
                aria-current={isNext ? 'step' : undefined}
                className="group relative flex items-center gap-4 rounded-xl sm:flex-col sm:gap-3 sm:px-2 sm:text-center"
              >
                <span
                  className={`press relative grid size-12 shrink-0 place-items-center rounded-full border-2 group-hover:border-chalk ${look}`}
                >
                  <Icon size={20} aria-hidden />
                  {isDone && (
                    <span className="absolute -right-1 -bottom-1 grid size-5 place-items-center rounded-full bg-teal text-ink">
                      <Check size={13} strokeWidth={3} aria-label="Сделано" />
                    </span>
                  )}
                </span>
                <span className="min-w-0 sm:w-full">
                  <span className={`block font-medium ${isDone || isNext ? '' : 'text-ash'}`}>
                    {name}
                  </span>
                  <span className="block truncate text-sm text-ash">{note}</span>
                </span>
              </Link>
            </li>
          )
        })}
      </ol>
      <div className="mt-8 flex flex-wrap items-center justify-between gap-x-10 gap-y-5 border-t border-seam/50 pt-6">
        <div className="min-w-0 flex-1 basis-80">
          <h2 className="text-lg font-semibold">{advice.title}</h2>
          <p className="mt-1 max-w-prose text-ash">{advice.text}</p>
        </div>
        <div className="flex flex-wrap gap-3">
          {next === 'data' && children}
          <Link to={advice.to} className={buttonClass()}>
            {advice.action} <ArrowRight size={18} aria-hidden />
          </Link>
        </div>
      </div>
    </section>
  )
}
