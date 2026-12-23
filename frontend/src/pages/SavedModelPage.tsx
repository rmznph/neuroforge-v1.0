import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Facts } from '../components/ui/Facts'
import { Field } from '../components/ui/Field'
import { Select } from '../components/ui/Select'
import { MetricTable } from '../features/analytics/Quality'
import { FilePrediction } from '../features/inference/FilePrediction'
import { initialValues, PredictionForm, readValues } from '../features/inference/PredictionForm'
import { ExportModel } from '../features/registry/ExportModel'
import { describeNetwork, describeSettings } from '../features/training/labels'
import { describeError, describeRefusal } from '../services/api'
import {
  deleteSavedModel,
  getSavedModel,
  listSavedModels,
  updateSavedModel,
} from '../services/registry'
import type { SavedModel } from '../types/registry'
import { formatDuration } from '../utils/format'

const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })

export function SavedModelPage() {
  const { savedId = '' } = useParams()
  const model = useQuery({
    queryKey: ['saved-models', savedId],
    queryFn: () => getSavedModel(savedId),
  })
  if (model.isPending) return <p className="text-ash">Загружаем модель…</p>
  if (model.isError) {
    const notFound = 'Такой модели нет. Возможно, её удалили.'
    return (
      <ErrorMessage>{describeError(model.error, { 404: notFound, 422: notFound })}</ErrorMessage>
    )
  }
  // The answers of one model must not stay on the page of another.
  return <Content key={savedId} model={model.data} />
}

function EditForm({ model, onClose }: { model: SavedModel; onClose: () => void }) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(model.name)
  const [description, setDescription] = useState(model.description)
  const save = useMutation({
    mutationFn: () => updateSavedModel(model.id, { name, description }),
    onSuccess: async () => {
      await queryClient.invalidateQueries({ queryKey: ['saved-models'] })
      onClose()
    },
  })
  return (
    <form
      className="mt-6 max-w-xl space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <Field
        label="Название"
        hint="Изменится у всех версий."
        required
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        multiline
        label="Описание этой версии"
        maxLength={2000}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      {save.isError && <ErrorMessage>{describeRefusal(save.error)}</ErrorMessage>}
      <div className="flex gap-3">
        <Button type="submit" disabled={!name.trim() || save.isPending}>
          Сохранить
        </Button>
        <Button variant="secondary" onClick={onClose}>
          Отмена
        </Button>
      </div>
    </form>
  )
}

function Header({ model }: { model: SavedModel }) {
  const id = useId()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [isEditing, setIsEditing] = useState(false)
  const all = useQuery({
    queryKey: ['saved-models', { projectId: model.project_id }],
    queryFn: () => listSavedModels(model.project_id),
  })
  const versions = all.data?.filter(({ name }) => name === model.name) ?? []
  const remove = useMutation({
    mutationFn: () => deleteSavedModel(model.id),
    onSuccess: async () => {
      await navigate(`/projects/${model.project_id}`)
      queryClient.removeQueries({ queryKey: ['saved-models', model.id] })
      await queryClient.invalidateQueries({ queryKey: ['saved-models'] })
    },
  })
  return (
    <div>
      <Link to={`/projects/${model.project_id}`} className="text-ash underline hover:text-chalk">
        К проекту
      </Link>
      <h1 className="mt-3 text-3xl font-bold wrap-anywhere">{model.name}</h1>
      <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-2 text-ash">
        {versions.length > 1 ? (
          <>
            <label htmlFor={id}>Версия</label>
            <Select
              id={id}
              value={model.id}
              options={versions.map((item) => [item.id, String(item.version)] as const)}
              onChange={(next) => void navigate(`/saved/${next}`)}
            />
          </>
        ) : (
          <span>Версия {model.version}</span>
        )}
        <span>сохранена {dateFormat.format(new Date(model.created_at))}</span>
        {model.run_id && (
          <Link to={`/training/${model.run_id}`} className="underline hover:text-chalk">
            Как её обучали
          </Link>
        )}
      </div>
      {isEditing ? (
        <EditForm model={model} onClose={() => setIsEditing(false)} />
      ) : (
        <>
          {model.description && (
            <p className="mt-4 max-w-prose whitespace-pre-line wrap-anywhere">
              {model.description}
            </p>
          )}
          <div className="mt-6 flex flex-wrap gap-3">
            <Button variant="secondary" onClick={() => setIsEditing(true)}>
              Изменить
            </Button>
            <Button
              variant="danger"
              disabled={remove.isPending}
              onClick={() => {
                const question = `Удалить «${model.name}», версию ${model.version}? Восстановить её не получится.`
                if (window.confirm(question)) remove.mutate()
              }}
            >
              Удалить
            </Button>
          </div>
        </>
      )}
      {remove.isError && (
        <div className="mt-4">
          <ErrorMessage>{describeError(remove.error)}</ErrorMessage>
        </div>
      )}
    </div>
  )
}

function ApiExample({ model }: { model: SavedModel }) {
  const { features } = model.transform
  const { row } = readValues(features, initialValues(features))
  return (
    <details>
      <summary className="w-fit cursor-pointer text-ash hover:text-chalk">
        Предсказания из своей программы
      </summary>
      <p className="mt-3 max-w-2xl text-sm">
        Отправьте на сервер POST-запрос с заголовком Authorization. Как его получить, написано в
        файле docs/api/README.md.
      </p>
      <pre className="mt-3 max-w-2xl overflow-x-auto rounded-md bg-plate p-4 text-sm">
        {`POST ${window.location.origin}/api/v1/inference/${model.id}\n\n${JSON.stringify({ rows: [row] }, null, 2)}`}
      </pre>
    </details>
  )
}

function Content({ model }: { model: SavedModel }) {
  const [mode, setMode] = useState<'row' | 'file'>('row')
  const { training } = model
  return (
    <div className="space-y-12">
      <Header model={model} />
      <section>
        <h2 className="mb-4 text-xl font-semibold">Проверить на новых данных</h2>
        <div role="group" aria-label="Что проверить" className="mb-6 flex flex-wrap gap-3">
          {(['row', 'file'] as const).map((item) => (
            <button
              key={item}
              type="button"
              aria-pressed={mode === item}
              onClick={() => setMode(item)}
              className={`border-b-2 px-1 py-1 ${mode === item ? 'border-straw' : 'border-transparent text-ash hover:text-chalk'}`}
            >
              {item === 'row' ? 'Один объект' : 'Файл с таблицей'}
            </button>
          ))}
        </div>
        {/* Both stay on the page, so switching does not lose what was entered. */}
        <div hidden={mode !== 'row'}>
          <PredictionForm model={model} />
        </div>
        <div hidden={mode !== 'file'}>
          <FilePrediction model={model} />
        </div>
        <div className="mt-8">
          <ApiExample model={model} />
        </div>
      </section>
      <ExportModel model={model} />
      <section>
        <h2 className="mb-4 text-xl font-semibold">Качество при обучении</h2>
        <MetricTable task={model.task} metrics={model.metrics} />
      </section>
      <section>
        <h2 className="mb-4 text-xl font-semibold">Как устроена</h2>
        <p className="mb-6 max-w-3xl">{describeNetwork(model.architecture).join(', ')}</p>
        <Facts
          items={[
            ...describeSettings({ ...training, task: model.task, engine: model.engine }),
            ['Пройдено эпох', String(training.epochs_done)],
            ['Время обучения', formatDuration(training.seconds)],
          ]}
        />
      </section>
    </div>
  )
}
