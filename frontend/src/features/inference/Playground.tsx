import { keepPreviousData, useQuery } from '@tanstack/react-query'
import { useId, useMemo, useState } from 'react'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Select } from '../../components/ui/Select'
import { Slider } from '../../components/ui/Slider'
import { useDebounced } from '../../hooks/useDebounced'
import { describeRefusal } from '../../services/api'
import { predictRow } from '../../services/registry'
import type { ModelFeature, Prediction, Row, SavedModel } from '../../types/registry'
import { formatNumber, formatPercent } from '../../utils/format'
import { toColumns } from '../network/columns'
import { NetworkCanvas } from '../network/NetworkCanvas'
import type { OutputLabel } from '../network/NetworkFigure'
import { initialValues, readValues, sliderLimits } from './values'

const SHOWN_CLASSES = 10

type FieldProps<K extends ModelFeature['kind']> = {
  feature: Extract<ModelFeature, { kind: K }>
  value: string
  error?: string
  onChange: (value: string) => void
}

function NumberInput({ feature, value, error, onChange }: FieldProps<'numeric'>) {
  const id = useId()
  const { name, low, high } = feature
  const number = Number(value.replace(/\s/g, '').replace(',', '.'))
  const isKnown = value.trim() !== '' && Number.isFinite(number)
  const hasRange = low !== undefined && high !== undefined && low < high
  const isUnusual = hasRange && isKnown && (number < low || number > high)
  const note =
    error ??
    (isUnusual
      ? `В обучающих данных было от ${formatNumber(low)} до ${formatNumber(high)}. Ответ может быть случайным.`
      : undefined)
  return (
    <div>
      <div className="flex items-center justify-between gap-3">
        <label htmlFor={id} className="min-w-0 text-sm font-medium wrap-anywhere">
          {name}
        </label>
        <input
          id={id}
          inputMode="decimal"
          autoComplete="off"
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={note && `${id}-note`}
          onChange={(event) => onChange(event.target.value)}
          className={`w-24 shrink-0 rounded-lg border bg-ink/60 px-2 py-1 text-right tabular-nums ${error ? 'border-alarm' : 'border-seam hover:border-ash/60'}`}
        />
      </div>
      {hasRange && (
        <Slider
          label={`${name}, ползунок`}
          {...sliderLimits(low, high)}
          value={isKnown ? number : (low + high) / 2}
          onChange={(next) => onChange(String(next).replace('.', ','))}
        />
      )}
      {note && (
        <p id={`${id}-note`} className={`mt-1 text-sm ${error ? 'text-alarm' : 'text-amber'}`}>
          {note}
        </p>
      )}
    </div>
  )
}

function CategoryInput({ feature, value, onChange }: FieldProps<'categorical'>) {
  const id = useId()
  return (
    <div className="grid grid-cols-[minmax(0,1fr)] gap-1.5">
      <label htmlFor={id} className="text-sm font-medium wrap-anywhere">
        {feature.name}
      </label>
      <Select
        id={id}
        value={value}
        // The filler may be a word that the training data does not have.
        options={[...new Set([...feature.categories, value])].map((name) => [name, name] as const)}
        onChange={onChange}
      />
    </div>
  )
}

function Answer({ prediction, target }: { prediction: Prediction; target: string }) {
  if (prediction.error) return <ErrorMessage>{prediction.error}</ErrorMessage>
  // The order of classes stays the same, otherwise the bars would jump under the eyes.
  const all = Object.entries(prediction.probabilities ?? {})
  const shares =
    all.length > SHOWN_CLASSES
      ? all.sort((a, b) => b[1] - a[1]).slice(0, SHOWN_CLASSES)
      : all
  return (
    <>
      <p className="text-sm text-ash wrap-anywhere">{target}</p>
      <p className="mt-1 text-2xl font-bold wrap-anywhere">
        {prediction.class ?? formatNumber(prediction.value ?? null)}
      </p>
      {prediction.confidence !== undefined && (
        <p className="mt-1 text-ash">
          Уверенность{' '}
          <span className="text-chalk tabular-nums">{formatPercent(prediction.confidence)}</span>
        </p>
      )}
      {shares.length > 0 && (
        <ul aria-label="Вероятности классов" className="mt-5 space-y-3 text-sm">
          {shares.map(([name, share]) => (
            <li key={name}>
              <span className="flex justify-between gap-3">
                <span title={name} className="truncate">
                  {name}
                </span>
                <span className="tabular-nums">{formatPercent(share)}</span>
              </span>
              <span className="mt-1 block h-1.5 overflow-hidden rounded-full bg-raise">
                <span
                  className={`block h-full origin-left rounded-full transition-transform duration-200 ease-out ${name === prediction.class ? 'bg-teal' : 'bg-azure'}`}
                  style={{ transform: `scaleX(${share})` }}
                />
              </span>
            </li>
          ))}
        </ul>
      )}
      {all.length > SHOWN_CLASSES && (
        <p className="mt-3 text-sm text-ash">
          Показаны {SHOWN_CLASSES} самых вероятных классов из {all.length}.
        </p>
      )}
    </>
  )
}

/** Names beside the last column. A single output of two classes is the share of the second. */
function outputLabels(model: SavedModel, prediction: Prediction | undefined): OutputLabel[] {
  const { name, classes } = model.transform.target
  const units = model.architecture.nodes.find(({ type }) => type === 'output')
  if (!classes) return [{ name }]
  const shown = units && 'units' in units && units.units === 1 ? classes.slice(1) : classes
  return shown.map((item) => ({ name: item, share: prediction?.probabilities?.[item] }))
}

/** Change the input and see at once how the signal and the answer change. */
export function Playground({ model }: { model: SavedModel }) {
  const { features, target } = model.transform
  const [values, setValues] = useState(() => initialValues(features))
  const { row, errors } = readValues(features, values)
  const hasErrors = Object.keys(errors).length > 0
  const current = JSON.stringify(row)
  const asked = useDebounced(hasErrors ? '' : current, 120)
  const answer = useQuery({
    queryKey: ['prediction', model.id, asked],
    queryFn: () => predictRow(model.id, JSON.parse(asked) as Row),
    enabled: asked !== '',
    placeholderData: keepPreviousData,
    // The weights of a saved model never change.
    staleTime: Infinity,
  })
  // An answer to other values must not look like the answer to these.
  const data = hasErrors ? undefined : answer.data
  const prediction = data?.predictions[0]
  const network = data?.network
  const { columns } = useMemo(
    () => toColumns(model.architecture, network),
    [model.architecture, network],
  )
  const inputs = useMemo(() => features.flatMap(({ outputs }) => outputs), [features])
  const set = (name: string) => (value: string) =>
    setValues((previous) => ({ ...previous, [name]: value }))

  return (
    <div className="grid border-y border-seam/50 lg:h-[clamp(30rem,calc(100dvh-10rem),46rem)] lg:grid-cols-[18rem_minmax(0,1fr)_17rem] lg:grid-rows-[minmax(0,1fr)]">
      <form
        aria-label="Входные значения"
        data-tour="inputs"
        onSubmit={(event) => event.preventDefault()}
        className="bg-plate/40 p-4 lg:overflow-y-auto lg:p-5"
      >
        <div className="mb-4 flex items-center justify-between gap-3">
          <h2 className="font-semibold">Что дано</h2>
          <button
            type="button"
            onClick={() => setValues(initialValues(features))}
            className="rounded text-sm text-ash underline decoration-seam underline-offset-4 hover:text-chalk"
          >
            Вернуть обычные
          </button>
        </div>
        <div className="space-y-4">
          {features.map((feature) =>
            feature.kind === 'categorical' ? (
              <CategoryInput
                key={feature.name}
                feature={feature}
                value={values[feature.name]!}
                onChange={set(feature.name)}
              />
            ) : (
              <NumberInput
                key={feature.name}
                feature={feature}
                value={values[feature.name]!}
                error={errors[feature.name]}
                onChange={set(feature.name)}
              />
            ),
          )}
        </div>
      </form>

      <div
        data-tour="stage"
        className="h-[22rem] border-seam/50 bg-ink max-lg:order-3 max-lg:border-t sm:h-[28rem] lg:h-auto lg:border-x"
      >
        <NetworkCanvas
          columns={columns}
          initialView="signal"
          isEmbedded
          inputs={inputs}
          outputs={outputLabels(model, prediction)}
          padding={{ top: 24, right: 20, bottom: 76, left: 20 }}
        />
      </div>

      <section
        aria-label="Ответ сети"
        aria-live="polite"
        data-tour="answer"
        className="bg-plate/40 p-4 max-lg:border-t max-lg:border-seam/50 lg:overflow-y-auto lg:p-5"
      >
        <h2 className="mb-3 font-semibold">Ответ сети</h2>
        {hasErrors ? (
          <p className="text-ash">Заполните поля слева, и ответ появится здесь.</p>
        ) : answer.isError ? (
          <ErrorMessage>{describeRefusal(answer.error)}</ErrorMessage>
        ) : prediction ? (
          <>
            <Answer prediction={prediction} target={target.name} />
            {data?.warnings.map((text) => (
              <p key={text} className="mt-4 text-sm text-amber">
                {text}
              </p>
            ))}
          </>
        ) : (
          <div role="status" aria-label="Считаем ответ" className="space-y-3">
            <div className="skeleton h-8" />
            <div className="skeleton h-24" />
          </div>
        )}
      </section>
    </div>
  )
}
