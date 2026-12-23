import { useQuery } from '@tanstack/react-query'
import { BrainCircuit } from 'lucide-react'
import { Link } from 'react-router'
import { buttonClass } from '../../components/ui/Button'
import { EmptyState, LoadingList } from '../../components/ui/EmptyState'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { ItemList } from '../../components/ui/ItemList'
import { PageHeader } from '../../components/ui/PageHeader'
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
    <>
      <PageHeader title="Обученные модели" />
      {models.isPending && <LoadingList label="Загружаем модели" />}
      {models.isError && <ErrorMessage>{describeError(models.error)}</ErrorMessage>}
      {models.data?.length === 0 && (
        <EmptyState
          icon={BrainCircuit}
          title="Здесь будут сети, которым можно задавать вопросы"
          text="Обучите модель и нажмите «Сохранить модель» на странице запуска. После этого сеть сможет отвечать на новых данных, и её можно будет скачать."
        >
          <Link to={`/projects/${projectId}/models`} className={buttonClass()}>
            Перейти к моделям
          </Link>
        </EmptyState>
      )}
      {models.data && models.data.length > 0 && (
        <ItemList
          items={models.data.map((model) => ({
            id: model.id,
            to: `/saved/${model.id}`,
            title: model.name,
            note: `Версия ${model.version}`,
            aside: describeQuality(model),
          }))}
        />
      )}
    </>
  )
}
