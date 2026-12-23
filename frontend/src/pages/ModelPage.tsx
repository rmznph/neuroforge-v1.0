import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { confirm } from '../components/ui/Confirm'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Select } from '../components/ui/Select'
import { DataSelect, toModelData } from '../features/model-builder/DataSelect'
import { ModelBuilder } from '../features/model-builder/ModelBuilder'
import { useLeaveGuard } from '../hooks/useLeaveGuard'
import { describeError } from '../services/api'
import {
  changeModelData,
  deleteModel,
  getModel,
  getVersion,
  listPreparedData,
  listVersions,
} from '../services/models'
import { useSetPlace } from '../stores/place'
import type { Architecture, ModelVersion } from '../types/model'

const UNSAVED = 'Уйти без сохранения?'
const UNSAVED_TEXT = 'В сети есть изменения, которых нет ни в одной версии. Они пропадут.'
const time = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function ModelPage() {
  const { modelId = '' } = useParams()
  // Another model must not inherit the state of this one.
  return <ModelEditor key={modelId} modelId={modelId} />
}

function ModelEditor({ modelId }: { modelId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [isDirty, setDirty] = useState(false)
  const allowLeaving = useLeaveGuard(isDirty, UNSAVED, UNSAVED_TEXT)

  const model = useQuery({ queryKey: ['models', modelId], queryFn: () => getModel(modelId) })
  const versions = useQuery({
    queryKey: ['models', modelId, 'versions'],
    queryFn: () => listVersions(modelId),
  })
  const projectId = model.data?.project_id
  useSetPlace(
    projectId && model.data
      ? { projectId, section: 'models', crumbs: [{ label: model.data.name }] }
      : null,
  )
  const prepared = useQuery({
    queryKey: ['prepared-data', projectId],
    queryFn: () => listPreparedData(projectId ?? ''),
    enabled: projectId !== undefined,
  })

  // `opened` is loaded into the editor; saving moves `current` on without reloading it.
  const [chosen, setChosen] = useState<{ opened: number; current: number } | null>(null)
  const latest = versions.data?.[0]?.number
  const opened = chosen?.opened ?? latest
  if (chosen === null && latest !== undefined) setChosen({ opened: latest, current: latest })

  const version = useQuery({
    queryKey: ['models', modelId, 'versions', opened],
    queryFn: () => getVersion(modelId, opened ?? 0),
    enabled: opened !== undefined,
    // A saved version never changes.
    staleTime: Infinity,
  })

  const changeData = useMutation({
    mutationFn: (value: string) => changeModelData(modelId, toModelData(value)),
    onSuccess: (updated) => queryClient.setQueryData(['models', modelId], updated),
  })
  const remove = useMutation({
    mutationFn: () => deleteModel(modelId),
    onSuccess: async () => {
      allowLeaving()
      await navigate(`/projects/${projectId ?? ''}/models`)
      queryClient.removeQueries({ queryKey: ['models', modelId] })
      await queryClient.invalidateQueries({ queryKey: ['models'] })
    },
  })

  const error = model.error ?? versions.error ?? version.error ?? prepared.error
  if (error) {
    const notFound = 'Такой модели нет. Возможно, её удалили.'
    return (
      <div className="px-5 py-10">
        <ErrorMessage>{describeError(error, { 404: notFound, 422: notFound })}</ErrorMessage>
      </div>
    )
  }
  if (!model.data || !versions.data || !version.data || !prepared.data || !chosen) {
    return (
      <div role="status" aria-label="Загружаем модель" className="p-4 lg:p-6">
        <div className="skeleton h-[70dvh]" />
      </div>
    )
  }

  const { name, task, preparation_id } = model.data
  const actionError = changeData.error ?? remove.error

  const openVersion = async (value: string) => {
    const question = {
      title: 'Открыть другую версию?',
      text: 'Несохранённые изменения пропадут.',
      action: 'Открыть версию',
    }
    if (isDirty && !(await confirm(question))) return
    setDirty(false)
    setChosen({ opened: Number(value), current: Number(value) })
  }
  const askToRemove = async () => {
    const isAgreed = await confirm({
      title: `Удалить модель «${name}»?`,
      text: 'Вместе с ней пропадут все версии сети и запуски обучения.',
      action: 'Удалить модель',
    })
    if (isAgreed) remove.mutate()
  }
  const handleSaved = (number: number, architecture: Architecture) => {
    setChosen({ ...chosen, current: number })
    const created_at = new Date().toISOString()
    queryClient.setQueryData<ModelVersion>(['models', modelId, 'versions', number], {
      number,
      created_at,
      architecture,
    })
    void queryClient.invalidateQueries({ queryKey: ['models', modelId, 'versions'], exact: true })
    void queryClient.invalidateQueries({ queryKey: ['models', { projectId }] })
  }
  const versionOptions = versions.data.map(({ number, created_at }): [string, string] => [
    String(number),
    `${number}, ${time.format(new Date(created_at))}`,
  ])
  if (!versionOptions.some(([number]) => number === String(chosen.current))) {
    versionOptions.unshift([String(chosen.current), String(chosen.current)])
  }

  return (
    <div className="lg:flex lg:h-[calc(100dvh-3.5rem)] lg:min-h-[36rem] lg:flex-col">
      <div className="flex flex-wrap items-center gap-x-6 gap-y-3 px-4 py-3 lg:px-6">
        <h1 className="min-w-0 flex-1 basis-60 truncate text-xl font-bold" title={name}>
          {name}
        </h1>
        <label className="flex max-w-full min-w-0 items-center gap-2 text-sm lg:max-w-68 xl:max-w-full">
          <span className="text-ash">Данные</span>
          <DataSelect
            value={preparation_id ?? task}
            options={prepared.data}
            disabled={changeData.isPending}
            onChange={(value) => changeData.mutate(value)}
          />
        </label>
        <label className="flex items-center gap-2 text-sm">
          <span className="text-ash">Версия</span>
          <Select<string>
            value={String(chosen.current)}
            options={versionOptions}
            onChange={(value) => void openVersion(value)}
          />
        </label>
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
      {actionError && (
        <div className="px-4 pb-4 lg:px-6">
          <ErrorMessage>{describeError(actionError)}</ErrorMessage>
        </div>
      )}
      <ModelBuilder
        key={chosen.opened}
        model={model.data}
        architecture={version.data.architecture}
        data={prepared.data.find(({ id }) => id === preparation_id)}
        onDirtyChange={setDirty}
        onSaved={handleSaved}
      />
    </div>
  )
}
