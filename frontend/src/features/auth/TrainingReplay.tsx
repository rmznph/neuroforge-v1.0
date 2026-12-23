import { useEffect, useMemo, useState } from 'react'
import { formatNumber, formatPercent } from '../../utils/format'
import { NetworkFigure, layout } from '../network/NetworkFigure'
import type { Column } from '../network/columns'
import recording from './recording.json'

const FRAME_MS = 420
const PAUSE_FRAMES = 8
const NAMES = {
  inputs: ['длина чашелистика', 'ширина чашелистика', 'длина лепестка', 'ширина лепестка'],
  outputs: ['щетинистый', 'разноцветный', 'виргинский'],
}
const SIDES = { left: 190, right: 130 }

const last = recording.frames.length - 1
const LAST_LAYER = recording.sizes.length - 1
const prefersStill = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches

function toRecordedColumns(frame: (typeof recording.frames)[number]): Column[] {
  return frame.layers.map(({ values, weights }, index) => {
    const size = recording.sizes[index]!
    const isOutput = index === LAST_LAYER
    return {
      id: String(index),
      block:
        index === 0
          ? { type: 'input', features: size }
          : { type: isOutput ? 'output' : 'dense', units: size },
      title: index === 0 ? 'Вход' : isOutput ? 'Выход' : `Слой ${index}`,
      size,
      neurons: Array.from({ length: size }, (_, i) => i),
      chips: index === 0 || isOutput ? [] : [{ id: `${index}a`, block: { type: 'relu' } }],
      values,
      biases: null,
      weights: weights ?? null,
    }
  })
}

/** A real training that was recorded once: the weights are not invented. */
export function TrainingReplay() {
  const [step, setStep] = useState(() => (prefersStill() ? last : 0))
  useEffect(() => {
    if (prefersStill()) return
    const timer = setInterval(
      () => setStep((value) => (value + 1) % (last + PAUSE_FRAMES)),
      FRAME_MS,
    )
    return () => clearInterval(timer)
  }, [])
  const frame = recording.frames[Math.min(step, last)]!
  const columns = useMemo(() => toRecordedColumns(frame), [frame])
  const place = layout(columns, SIDES)
  const facts = [
    ['Эпоха', String(frame.epoch)],
    ['Ошибка', formatNumber(frame.loss)],
    ['Верных ответов', formatPercent(frame.accuracy)],
  ] as const

  return (
    <figure className="flex h-full flex-col items-center justify-center">
      <div className="origin-center max-2xl:scale-90">
        <NetworkFigure
          columns={columns}
          place={place}
          view="weights"
          inputs={NAMES.inputs}
          outputs={NAMES.outputs.map((name) => ({ name }))}
        />
      </div>
      <dl className="flex gap-10">
        {facts.map(([name, value]) => (
          <div key={name} className="min-w-24">
            <dt className="text-sm text-ash">{name}</dt>
            <dd className="mt-0.5 text-xl font-semibold tabular-nums">{value}</dd>
          </div>
        ))}
      </dl>
      <figcaption className="mt-6 max-w-md text-center text-sm text-ash">
        Запись настоящего обучения: сеть учится узнавать вид ириса по размерам цветка.
      </figcaption>
    </figure>
  )
}
