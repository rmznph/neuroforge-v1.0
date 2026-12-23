import { useMutation } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { describeRefusal } from '../../services/api'
import { predictRow } from '../../services/registry'
import type { ModelFeature, Prediction, Row, SavedModel } from '../../types/registry'
import { formatNumber, formatPercent } from '../../utils/format'

const SHOWN_CLASSES = 10

/** Typical values, so that a prediction can be tried at once. */
export function initialValues(features: ModelFeature[]): Record<string, string> {
  return Object.fromEntries(
    features.map((feature) => [
      feature.name,
      feature.kind === 'numeric'
        ? feature.fill === null
          ? ''
          : String(Number(feature.fill.toPrecision(4))).replace('.', ',')
        : (feature.fill ?? feature.categories[0] ?? ''),
    ]),
  )
}

/** The row for the server and messages for the fields that need attention. */
export function readValues(features: ModelFeature[], values: Record<string, string>) {
  const row: Row = {}
  const errors: Record<string, string> = {}
  for (const { name, kind, fill } of features) {
    const text = (values[name] ?? '').trim()
    if (text === '') {
      row[name] = null
      if (fill === null) errors[name] = 'Заполните это поле'
    } else if (kind === 'categorical') {
      row[name] = text
    } else {
      const number = Number(text.replace(/\s/g, '').replace(',', '.'))
      if (Number.isFinite(number)) row[name] = number
      else errors[name] = 'Введите число'
    }
  }
  return { row, errors }
}

function CategoryField({
  feature,
  value,
  onChange,
}: {
  feature: Extract<ModelFeature, { kind: 'categorical' }>
  value: string
  onChange: (value: string) => void
}) {
  const id = useId()
  return (
    <div className="flex min-w-0 flex-col items-start">
      <label htmlFor={id} className="mb-1.5 block max-w-full text-sm font-medium wrap-anywhere">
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
  const shares = Object.entries(prediction.probabilities ?? {}).sort((a, b) => b[1] - a[1])
  return (
    <>
      <p className="text-ash">Ответ сети, {target}</p>
      <p className="text-3xl font-bold wrap-anywhere">
        {prediction.class ?? formatNumber(prediction.value ?? null)}
      </p>
      {prediction.confidence !== undefined && (
        <p className="mt-1">Уверенность {formatPercent(prediction.confidence)}</p>
      )}
      {shares.length > 0 && (
        <ul aria-label="Вероятности классов" className="mt-5 max-w-xl space-y-2 text-sm">
          {shares.slice(0, SHOWN_CLASSES).map(([name, share]) => (
            <li key={name} className="grid grid-cols-[7rem_1fr_4rem] items-center gap-3">
              <span title={name} className="truncate">
                {name}
              </span>
              <span className="h-2 rounded-r bg-steel" style={{ width: `${share * 100}%` }} />
              <span className="text-right tabular-nums">{formatPercent(share)}</span>
            </li>
          ))}
        </ul>
      )}
      {shares.length > SHOWN_CLASSES && (
        <p className="mt-2 text-sm text-ash">
          Показаны {SHOWN_CLASSES} самых вероятных классов из {shares.length}.
        </p>
      )}
    </>
  )
}

export function PredictionForm({ model }: { model: SavedModel }) {
  const { features, target } = model.transform
  const [values, setValues] = useState(() => initialValues(features))
  const [isChecked, setIsChecked] = useState(false)
  const { row, errors } = readValues(features, values)
  const predict = useMutation({ mutationFn: () => predictRow(model.id, row) })
  const set = (name: string, value: string) => {
    setValues((current) => ({ ...current, [name]: value }))
    // The old answer does not belong to the new values.
    predict.reset()
  }
  const prediction = predict.data?.predictions[0]

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <form
        aria-label="Один объект"
        noValidate
        className="space-y-5"
        onSubmit={(event) => {
          event.preventDefault()
          setIsChecked(true)
          if (Object.keys(errors).length === 0) predict.mutate()
        }}
      >
        <div className="grid items-start gap-x-6 gap-y-4 sm:grid-cols-2">
          {features.map((feature) =>
            feature.kind === 'categorical' ? (
              <CategoryField
                key={feature.name}
                feature={feature}
                value={values[feature.name]!}
                onChange={(value) => set(feature.name, value)}
              />
            ) : (
              <Field
                key={feature.name}
                label={feature.name}
                inputMode="decimal"
                value={values[feature.name]}
                error={isChecked ? errors[feature.name] : undefined}
                onChange={(event) => set(feature.name, event.target.value)}
              />
            ),
          )}
        </div>
        <Button type="submit" disabled={predict.isPending}>
          Получить ответ
        </Button>
      </form>
      <div aria-live="polite">
        {predict.isError && <ErrorMessage>{describeRefusal(predict.error)}</ErrorMessage>}
        {predict.data && prediction && (
          <>
            <Answer prediction={prediction} target={`столбец «${target.name}»`} />
            {predict.data.warnings.map((text) => (
              <p key={text} className="mt-4 text-straw">
                {text}
              </p>
            ))}
            <p className="mt-4 text-sm text-ash">
              Расчёт занял {formatNumber(predict.data.inference_time_ms)} мс.
            </p>
          </>
        )}
        {predict.isIdle && (
          <p className="text-ash">
            Подставлены значения из обучающих данных. Измените их и посмотрите, что ответит сеть.
          </p>
        )}
      </div>
    </div>
  )
}
