import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Link, useNavigate, useParams, useSearchParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { DataOverview } from '../features/datasets/DataOverview'
import { PreparationForm } from '../features/datasets/PreparationForm'
import { PreparationList } from '../features/datasets/PreparationList'
import { describeError } from '../services/api'
import { deleteDataset, getDataset, getDatasetContent } from '../services/datasets'
import { formatBytes } from '../utils/format'

export function DatasetPage() {
  const { datasetId = '' } = useParams()
  const [searchParams] = useSearchParams()
  const isPreparation = searchParams.get('tab') === 'preparation'
  const navigate = useNavigate()
  const queryClient = useQueryClient()

  const dataset = useQuery({
    queryKey: ['datasets', datasetId],
    queryFn: () => getDataset(datasetId),
    refetchInterval: ({ state }) =>
      state.data?.version.status === 'processing' ? 1000 : false,
  })
  const content = useQuery({
    queryKey: ['datasets', datasetId, 'content'],
    queryFn: () => getDatasetContent(datasetId),
    enabled: dataset.data?.version.status === 'ready',
    // An uploaded file never changes.
    staleTime: Infinity,
  })
  const remove = useMutation({
    mutationFn: () => deleteDataset(datasetId),
    onSuccess: async () => {
      await navigate(`/projects/${dataset.data?.project_id ?? ''}`)
      queryClient.removeQueries({ queryKey: ['datasets', datasetId] })
      await queryClient.invalidateQueries({ queryKey: ['datasets'] })
    },
  })

  if (dataset.isPending) return <p className="text-ash">Загружаем датасет…</p>
  if (dataset.isError) {
    const notFound = 'Такого датасета нет. Возможно, его удалили.'
    return (
      <ErrorMessage>{describeError(dataset.error, { 404: notFound, 422: notFound })}</ErrorMessage>
    )
  }

  const { name, project_id, version } = dataset.data
  const confirmRemoval = () => {
    if (window.confirm(`Удалить датасет «${name}» и подготовленные из него выборки?`)) {
      remove.mutate()
    }
  }
  const tabClass = (active: boolean) =>
    `border-b-2 pb-2 ${active ? 'border-straw' : 'border-transparent text-ash hover:text-chalk'}`

  return (
    <>
      <Link to={`/projects/${project_id}`} className="text-ash underline hover:text-chalk">
        К проекту
      </Link>
      <div className="mt-3 flex flex-wrap items-start justify-between gap-4">
        <div className="min-w-0">
          <h1 className="text-3xl font-bold wrap-anywhere">{name}</h1>
          <p className="mt-2 text-ash wrap-anywhere">
            Файл {version.filename}, {formatBytes(version.size_bytes)}
          </p>
        </div>
        <Button variant="danger" onClick={confirmRemoval} disabled={remove.isPending}>
          Удалить датасет
        </Button>
      </div>
      {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}

      <div className="mt-8">
        {version.status === 'processing' && (
          <p role="status" className="text-ash">
            Анализируем файл. Страница обновится сама.
          </p>
        )}
        {version.status === 'failed' && (
          <ErrorMessage>{version.error ?? 'Не удалось обработать файл.'}</ErrorMessage>
        )}
        {content.isError && <ErrorMessage>{describeError(content.error)}</ErrorMessage>}
        {content.data && (
          <>
            <nav aria-label="Разделы датасета" className="mb-8 flex gap-6 border-b border-seam/60">
              <Link
                to="?"
                aria-current={isPreparation ? undefined : 'page'}
                className={tabClass(!isPreparation)}
              >
                Обзор
              </Link>
              <Link
                to="?tab=preparation"
                aria-current={isPreparation ? 'page' : undefined}
                className={tabClass(isPreparation)}
              >
                Подготовка
              </Link>
            </nav>
            {isPreparation ? (
              <div className="space-y-12">
                <PreparationForm datasetId={datasetId} profile={content.data.profile} />
                <PreparationList datasetId={datasetId} />
              </div>
            ) : (
              <DataOverview content={content.data} />
            )}
          </>
        )}
      </div>
    </>
  )
}
