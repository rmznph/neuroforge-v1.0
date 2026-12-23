import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { SlidersHorizontal } from 'lucide-react'
import { buttonClass } from '../components/ui/Button'
import { EmptyState } from '../components/ui/EmptyState'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { ItemList } from '../components/ui/ItemList'
import { PageHeader } from '../components/ui/PageHeader'
import { describeResult } from '../features/dashboard/Dashboard'
import { ENGINE_NAMES, isActive, runTitle } from '../features/training/labels'
import { RunForm } from '../features/training/RunForm'
import { describeError } from '../services/api'
import { getModel, listVersions } from '../services/models'
import { listRuns } from '../services/training'
import { useSetPlace } from '../stores/place'

const time = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function TrainingPage() {
  const { modelId = '' } = useParams()
  const model = useQuery({ queryKey: ['models', modelId], queryFn: () => getModel(modelId) })
  const versions = useQuery({
    queryKey: ['models', modelId, 'versions'],
    queryFn: () => listVersions(modelId),
  })
  const runs = useQuery({
    queryKey: ['runs', modelId],
    queryFn: () => listRuns(modelId),
    refetchInterval: ({ state }) => (state.data?.some(isActive) ? 2000 : false),
  })

  useSetPlace(
    model.data
      ? {
          projectId: model.data.project_id,
          section: 'models',
          crumbs: [
            { label: model.data.name, to: `/models/${modelId}` },
            { label: 'Обучение' },
          ],
        }
      : null,
  )

  const error = model.error ?? versions.error ?? runs.error
  if (error) {
    const notFound = 'Такой модели нет. Возможно, её удалили.'
    return <ErrorMessage>{describeError(error, { 404: notFound, 422: notFound })}</ErrorMessage>
  }
  if (!model.data || !versions.data || !runs.data) {
    return (
      <div role="status" aria-label="Загружаем модель" className="space-y-6">
        <div className="skeleton h-9 w-64" />
        <div className="skeleton h-72" />
      </div>
    )
  }

  return (
    <>
      <PageHeader
        title="Обучение"
        text={
          model.data.preparation_id
            ? 'Для первого раза подходят настройки по умолчанию. Всё, что непонятно, объяснят знаки вопроса.'
            : undefined
        }
      />
      {model.data.preparation_id ? (
        <RunForm
          key={modelId}
          modelId={modelId}
          task={model.data.task}
          versions={versions.data.map(({ number, created_at }) => [
            String(number),
            `${number}, ${time.format(new Date(created_at))}`,
          ])}
          previous={runs.data[0]}
        />
      ) : (
        <EmptyState
          icon={SlidersHorizontal}
          title="Модели не на чем учиться"
          text="Откройте редактор сети и выберите вверху подготовленные данные. Если их ещё нет, сначала загрузите таблицу и подготовьте её."
        >
          <Link to={`/models/${modelId}`} className={buttonClass()}>
            Открыть редактор
          </Link>
          <Link
            to={`/projects/${model.data.project_id}/data`}
            className={buttonClass({ variant: 'secondary' })}
          >
            Перейти к данным
          </Link>
        </EmptyState>
      )}

      {runs.data.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 className="text-lg font-semibold">Запуски этой модели</h2>
            <Link
              to={`/projects/${model.data.project_id}/experiments`}
              className="text-ash underline decoration-seam underline-offset-4 hover:text-chalk"
            >
              Сравнить запуски
            </Link>
          </div>
          <ItemList
            items={runs.data.map((run) => ({
              id: run.id,
              to: `/training/${run.id}`,
              title: runTitle(run),
              note: describeResult(run),
              aside: `${ENGINE_NAMES[run.engine]}, версия ${run.version_number}, эпох: ${run.epochs_done} из ${run.config.epochs}, ${time.format(new Date(run.created_at))}`,
            }))}
          />
        </section>
      )}
    </>
  )
}
