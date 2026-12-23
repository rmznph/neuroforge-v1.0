import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { useId, useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { confirm } from '../components/ui/Confirm'
import { Dialog } from '../components/ui/Dialog'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Facts } from '../components/ui/Facts'
import { Field } from '../components/ui/Field'
import { Select } from '../components/ui/Select'
import { Tabs, useTab } from '../components/ui/Tabs'
import { MetricTable } from '../features/analytics/Quality'
import { FilePrediction } from '../features/inference/FilePrediction'
import { Playground } from '../features/inference/Playground'
import { initialValues, readValues } from '../features/inference/values'
import { ExportModel } from '../features/registry/ExportModel'
import { describeNetwork, describeSettings } from '../features/training/labels'
import { describeError, describeRefusal } from '../services/api'
import {
  deleteSavedModel,
  getSavedModel,
  listSavedModels,
  updateSavedModel,
} from '../services/registry'
import { useSetPlace } from '../stores/place'
import type { SavedModel } from '../types/registry'
import { formatDuration } from '../utils/format'

const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })

export function SavedModelPage() {
  const { savedId = '' } = useParams()
  const model = useQuery({
    queryKey: ['saved-models', savedId],
    queryFn: () => getSavedModel(savedId),
  })
  useSetPlace(
    model.data
      ? {
          projectId: model.data.project_id,
          section: 'saved',
          crumbs: [{ label: model.data.name }],
        }
      : null,
  )
  if (model.isPending) {
    return (
      <div role="status" aria-label="Загружаем модель" className="space-y-4 p-4 lg:p-6">
        <div className="skeleton h-9 w-64" />
        <div className="skeleton h-[60dvh]" />
      </div>
    )
  }
  if (model.isError) {
    const notFound = 'Такой модели нет. Возможно, её удалили.'
    return (
      <div className="p-4 lg:p-8">
        <ErrorMessage>{describeError(model.error, { 404: notFound, 422: notFound })}</ErrorMessage>
      </div>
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
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-lg font-semibold">Изменение модели</h2>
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
      await navigate(`/projects/${model.project_id}/saved`)
      queryClient.removeQueries({ queryKey: ['saved-models', model.id] })
      await queryClient.invalidateQueries({ queryKey: ['saved-models'] })
    },
  })
  const askToRemove = async () => {
    const isAgreed = await confirm({
      title: `Удалить «${model.name}», версию ${model.version}?`,
      text: 'Восстановить её не получится. Запуск обучения останется.',
      action: 'Удалить модель',
    })
    if (isAgreed) remove.mutate()
  }
  return (
    <div className="px-4 py-3 lg:px-6">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <div className="mr-auto min-w-0">
          <h1 className="text-xl font-bold wrap-anywhere">{model.name}</h1>
          <p className="flex flex-wrap gap-x-3 text-sm text-ash">
            Версия {model.version}, сохранена {dateFormat.format(new Date(model.created_at))}
            {model.run_id && (
              <Link
                to={`/training/${model.run_id}`}
                className="underline decoration-seam underline-offset-4 hover:text-chalk"
              >
                Как её обучали
              </Link>
            )}
          </p>
        </div>
        {versions.length > 1 && (
          <div className="flex items-center gap-2 text-sm">
            <label htmlFor={id} className="text-ash">
              Версия
            </label>
            <Select
              id={id}
              value={model.id}
              options={versions.map((item) => [item.id, String(item.version)] as const)}
              onChange={(next) => void navigate(`/saved/${next}`)}
            />
          </div>
        )}
        <div className="flex gap-1">
          <Button
            variant="quiet"
            size="icon"
            aria-label="Изменить модель"
            title="Изменить название и описание"
            onClick={() => setIsEditing(true)}
          >
            <Pencil size={18} aria-hidden />
          </Button>
          <Button
            variant="quiet"
            size="icon"
            aria-label="Удалить модель"
            title="Удалить модель"
            disabled={remove.isPending}
            onClick={() => void askToRemove()}
          >
            <Trash2 size={18} aria-hidden />
          </Button>
        </div>
      </div>
      {model.description && (
        <p className="mt-2 max-w-prose whitespace-pre-line wrap-anywhere">{model.description}</p>
      )}
      {isEditing && (
        <Dialog
          label="Изменение модели"
          onClose={() => setIsEditing(false)}
          className="pop m-auto w-[min(32rem,calc(100vw-2rem))] rounded-2xl p-6"
        >
          <EditForm model={model} onClose={() => setIsEditing(false)} />
        </Dialog>
      )}
      {remove.isError && (
        <div className="mt-3">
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

const TABS = [
  ['file', 'Файл с таблицей'],
  ['quality', 'Качество'],
  ['export', 'Скачать'],
  ['structure', 'Как устроена'],
] as const

function Content({ model }: { model: SavedModel }) {
  const tab = useTab(TABS)
  const { training } = model
  return (
    <>
      <Header model={model} />
      <Playground model={model} />
      <div className="mx-auto max-w-5xl px-4 pt-6 pb-16 lg:px-8">
        <Tabs label="Разделы модели" tabs={TABS} />
        {/* Stays on the page, so that the answers are not lost when another tab is opened. */}
        <div hidden={tab !== 'file'}>
          <FilePrediction model={model} />
        </div>
        {tab === 'quality' && <MetricTable task={model.task} metrics={model.metrics} />}
        {tab === 'export' && (
          <div className="space-y-8">
            <ExportModel model={model} />
            <ApiExample model={model} />
          </div>
        )}
        {tab === 'structure' && (
          <>
            <p className="mb-6 max-w-3xl">{describeNetwork(model.architecture).join(', ')}</p>
            <Facts
              items={[
                ...describeSettings({ ...training, task: model.task, engine: model.engine }),
                ['Пройдено эпох', String(training.epochs_done)],
                ['Время обучения', formatDuration(training.seconds)],
              ]}
            />
          </>
        )}
      </div>
    </>
  )
}
