import { keepPreviousData, useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Term } from '../../components/help/Term'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field, Label } from '../../components/ui/Field'
import { Select } from '../../components/ui/Select'
import { useDebounced } from '../../hooks/useDebounced'
import { describeError } from '../../services/api'
import { createPreparation, validatePreparation } from '../../services/datasets'
import type { PreparationConfig, Profile } from '../../types/dataset'
import { defaultConfig, defaultFeature, guessTask } from './config'
import { FeatureTable } from './FeatureTable'

const TASKS = [
  ['classification', 'Классификация'],
  ['regression', 'Регрессия'],
] as const
const MIN_TRAIN = 10
const MAX_SEED = 2 ** 32 - 1

const wholeNumber = (text: string, max: number) =>
  Math.min(max, Math.max(0, Math.trunc(Number(text) || 0)))

type Props = { datasetId: string; profile: Profile; onPrepared: () => void }

export function PreparationForm({ datasetId, profile, onPrepared }: Props) {
  const id = useId()
  const queryClient = useQueryClient()
  const [config, setConfig] = useState(() => defaultConfig(profile))
  const { split } = config
  const splitIsValid = split.train >= MIN_TRAIN

  const checked = useDebounced(config, 300)
  const validation = useQuery({
    queryKey: ['validation', datasetId, checked],
    queryFn: () => validatePreparation(datasetId, checked),
    enabled: checked.split.train >= MIN_TRAIN,
    placeholderData: keepPreviousData,
  })
  const issues = validation.data?.issues ?? []
  const isChecked = checked === config && validation.isSuccess && !validation.isPlaceholderData
  const hasErrors = issues.some(({ severity }) => severity === 'error')

  const prepare = useMutation({
    mutationFn: () => createPreparation(datasetId, config),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['preparations', datasetId] })
      onPrepared()
    },
  })

  const update = (changes: Partial<PreparationConfig>) => setConfig({ ...config, ...changes })

  const changeTarget = (target: string) => {
    const oldTarget = profile.columns.find(({ name }) => name === config.target)
    const included = new Map(config.features.map((feature) => [feature.name, feature]))
    if (oldTarget) included.set(oldTarget.name, defaultFeature(oldTarget))
    included.delete(target)
    update({
      target,
      task: guessTask(profile.columns.find(({ name }) => name === target)),
      features: profile.columns.flatMap(({ name }) => included.get(name) ?? []),
    })
  }

  const changeShare = (key: 'validation' | 'test', text: string) => {
    const next = { ...split, [key]: wholeNumber(text, 90) }
    update({ split: { ...next, train: 100 - next.validation - next.test } })
  }

  const featureColumns = profile.columns.filter(({ name }) => name !== config.target)
  const featureNames = new Set(featureColumns.map(({ name }) => name))
  const generalIssues = issues.filter(({ column }) => !column || !featureNames.has(column))

  return (
    <form
      className="space-y-10"
      onSubmit={(event) => {
        event.preventDefault()
        prepare.mutate()
      }}
    >
      <section>
        <h2 className="mb-4 text-lg font-semibold">Что предсказывать</h2>
        <div className="flex flex-wrap gap-6">
          <div className="min-w-0">
            <Label htmlFor={`${id}-target`} text="Целевой столбец" term="target" />
            <Select
              id={`${id}-target`}
              value={config.target}
              options={profile.columns.map(({ name }) => [name, name] as const)}
              onChange={changeTarget}
            />
          </div>
          <div>
            <Label htmlFor={`${id}-task`} text="Задача" term="task" />
            <Select
              id={`${id}-task`}
              value={config.task}
              options={TASKS}
              onChange={(task) => update({ task })}
            />
          </div>
        </div>
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">По каким признакам</h2>
        <p className="mb-4 max-w-prose text-ash">
          Снимите отметку со столбцов, которые не помогают предсказанию, например с номеров и имён.
        </p>
        <FeatureTable
          columns={featureColumns}
          features={config.features}
          issues={issues}
          onChange={(features) => update({ features })}
        />
      </section>

      <section>
        <h2 className="mb-1 text-lg font-semibold">Как разделить строки</h2>
        <p className="mb-4 max-w-prose text-ash">
          На обучающую выборку <Term id="train" /> останется {split.train}%. Заполнение и масштаб
          считаются только по ней.
        </p>
        <div className="grid max-w-xl gap-5 sm:grid-cols-3">
          <Field
            label="Валидационная, %"
            term="validation"
            type="number"
            min={0}
            max={90}
            value={split.validation}
            onChange={(event) => changeShare('validation', event.target.value)}
          />
          <Field
            label="Тестовая, %"
            term="test"
            type="number"
            min={0}
            max={90}
            value={split.test}
            onChange={(event) => changeShare('test', event.target.value)}
          />
          <Field
            label="Random Seed"
            term="seed"
            type="number"
            min={0}
            max={MAX_SEED}
            value={split.seed}
            onChange={(event) =>
              update({ split: { ...split, seed: wholeNumber(event.target.value, MAX_SEED) } })
            }
          />
        </div>
        <div className="mt-5 space-y-2">
          {config.task === 'classification' && (
            <label className="flex items-center gap-2.5">
              <input
                type="checkbox"
                checked={split.stratify}
                onChange={(event) =>
                  update({ split: { ...split, stratify: event.target.checked } })
                }
               
              />
              Сохранить доли классов в каждой выборке
            </label>
          )}
          <label className="flex items-center gap-2.5">
            <input
              type="checkbox"
              checked={config.drop_duplicates}
              onChange={(event) => update({ drop_duplicates: event.target.checked })}
             
            />
            Удалить повторяющиеся строки
          </label>
        </div>
      </section>

      <div className="space-y-3">
        {!splitIsValid && (
          <ErrorMessage>Оставьте на обучающую выборку не меньше {MIN_TRAIN}%.</ErrorMessage>
        )}
        {generalIssues.map(({ message, severity }) => (
          <p key={message} className={severity === 'error' ? 'text-alarm' : 'text-amber'}>
            {message}
          </p>
        ))}
        {validation.isError && <ErrorMessage>{describeError(validation.error)}</ErrorMessage>}
        {prepare.isError && <ErrorMessage>{describeError(prepare.error)}</ErrorMessage>}
        <Button
          type="submit"
          disabled={!splitIsValid || !isChecked || hasErrors || prepare.isPending}
        >
          Подготовить данные
        </Button>
      </div>
    </form>
  )
}
