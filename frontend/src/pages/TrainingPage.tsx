import { useQuery } from '@tanstack/react-query'
import { Link, useParams } from 'react-router'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { ENGINE_NAMES, isActive, runTitle, STATUS_NAMES } from '../features/training/labels'
import { RunForm } from '../features/training/RunForm'
import { describeError } from '../services/api'
import { getModel, listVersions } from '../services/models'
import { listRuns } from '../services/training'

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

  const error = model.error ?? versions.error ?? runs.error
  if (error) {
    const notFound = 'Такой модели нет. Возможно, её удалили.'
    return <ErrorMessage>{describeError(error, { 404: notFound, 422: notFound })}</ErrorMessage>
  }
  if (!model.data || !versions.data || !runs.data) {
    return <p className="text-ash">Загружаем модель…</p>
  }

  return (
    <>
      <Link to={`/models/${modelId}`} className="text-ash underline hover:text-chalk">
        К редактору сети
      </Link>
      <h1 className="mt-3 text-3xl font-bold break-words">Обучение: {model.data.name}</h1>

      <section className="mt-8">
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
          <p className="max-w-xl">
            Модели не на чем учиться.{' '}
            <Link to={`/models/${modelId}`} className="underline">
              Откройте редактор
            </Link>{' '}
            и выберите вверху подготовленные данные.
          </p>
        )}
      </section>

      {runs.data.length > 0 && (
        <section className="mt-12">
          <div className="mb-4 flex flex-wrap items-baseline justify-between gap-x-6">
            <h2 className="text-xl font-semibold">Запуски</h2>
            <Link
              to={`/projects/${model.data.project_id}/experiments`}
              className="text-ash underline hover:text-chalk"
            >
              Сравнить запуски
            </Link>
          </div>
          <ul className="divide-y divide-seam/60 border-y border-seam/60">
            {runs.data.map((run) => (
              <li key={run.id}>
                <Link
                  to={`/training/${run.id}`}
                  className="flex flex-wrap items-baseline justify-between gap-x-6 px-2 py-4 hover:bg-plate"
                >
                  <span className="font-medium">
                    {runTitle(run)}{' '}
                    <span className={run.status === 'failed' ? 'text-alarm' : 'text-ash'}>
                      {STATUS_NAMES[run.status].toLowerCase()}
                    </span>
                  </span>
                  <span className="text-sm text-ash">
                    {ENGINE_NAMES[run.engine]}, версия сети {run.version_number}, эпох:{' '}
                    {run.epochs_done} из {run.config.epochs},{' '}
                    {time.format(new Date(run.created_at))}
                  </span>
                </Link>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  )
}
