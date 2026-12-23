import { useQuery } from '@tanstack/react-query'
import { Link } from 'react-router'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { describeError } from '../../services/api'
import { listSavedModels } from '../../services/registry'
import type { SavedModelSummary } from '../../types/registry'
import { METRICS } from '../training/labels'

/** The main metric on the data that says the most about the model. */
function describeQuality({ task, metrics }: SavedModelSummary): string {
  const { key, name, format } = METRICS[task][0]!
  const split = (['test', 'validation', 'train'] as const).find((item) => metrics[item])
  const value = split && metrics[split]?.[key]
  if (value == null) return task === 'classification' ? 'Классификация' : 'Регрессия'
  const place = { test: 'на тесте', validation: 'на валидации', train: 'на обучении' }[split!]
  return `${name} ${place} ${format(value)}`
}

export function SavedModelList({ projectId }: { projectId: string }) {
  const models = useQuery({
    queryKey: ['saved-models', { projectId }],
    queryFn: () => listSavedModels(projectId),
  })
  return (
    <section className="mt-12">
      <h2 className="mb-4 text-xl font-semibold">Обученные модели</h2>
      {models.isPending && <p className="text-ash">Загружаем список…</p>}
      {models.isError && <ErrorMessage>{describeError(models.error)}</ErrorMessage>}
      {models.data?.length === 0 && (
        <p className="max-w-md text-ash">
          Здесь появятся сети, готовые отвечать на новых данных. Обучите модель и нажмите
          «Сохранить модель» на странице запуска.
        </p>
      )}
      {models.data && models.data.length > 0 && (
        <ul className="divide-y divide-seam/60 border-y border-seam/60">
          {models.data.map((model) => (
            <li key={model.id}>
              <Link
                to={`/saved/${model.id}`}
                className="flex flex-wrap items-baseline justify-between gap-x-6 px-2 py-4 hover:bg-plate"
              >
                <span className="flex min-w-0 gap-2">
                  <span className="truncate font-medium">{model.name}</span>
                  <span className="shrink-0 text-ash">версия {model.version}</span>
                </span>
                <span className="text-sm text-ash">{describeQuality(model)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
