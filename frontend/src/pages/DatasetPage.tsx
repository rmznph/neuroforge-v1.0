import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Trash2 } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { confirm } from '../components/ui/Confirm'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { PageHeader } from '../components/ui/PageHeader'
import { Tabs, useTab } from '../components/ui/Tabs'
import { DataOverview } from '../features/datasets/DataOverview'
import { PreparationForm } from '../features/datasets/PreparationForm'
import { PreparationList } from '../features/datasets/PreparationList'
import { describeError } from '../services/api'
import { deleteDataset, getDataset, getDatasetContent } from '../services/datasets'
import { useSetPlace } from '../stores/place'
import { formatBytes } from '../utils/format'

const TABS = [
  ['overview', 'Обзор'],
  ['preparation', 'Подготовка'],
] as const

export function DatasetPage() {
  const { datasetId = '' } = useParams()
  const tab = useTab(TABS)
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const preparation = useRef<HTMLDivElement>(null)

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
      await navigate(`/projects/${dataset.data?.project_id ?? ''}/data`)
      queryClient.removeQueries({ queryKey: ['datasets', datasetId] })
      await queryClient.invalidateQueries({ queryKey: ['datasets'] })
    },
  })

  useSetPlace(
    dataset.data
      ? {
          projectId: dataset.data.project_id,
          section: 'data',
          crumbs: [{ label: dataset.data.name }],
        }
      : null,
  )

  if (dataset.isPending) {
    return (
      <div role="status" aria-label="Загружаем датасет" className="space-y-6">
        <div className="skeleton h-9 w-64" />
        <div className="skeleton h-80" />
      </div>
    )
  }
  if (dataset.isError) {
    const notFound = 'Такого датасета нет. Возможно, его удалили.'
    return (
      <ErrorMessage>{describeError(dataset.error, { 404: notFound, 422: notFound })}</ErrorMessage>
    )
  }

  const { name, version } = dataset.data
  const askToRemove = async () => {
    const isAgreed = await confirm({
      title: `Удалить датасет «${name}»?`,
      text: 'Вместе с ним пропадут подготовленные из него выборки. Обученные модели останутся.',
      action: 'Удалить датасет',
    })
    if (isAgreed) remove.mutate()
  }

  return (
    <>
      <PageHeader
        title={name}
        text={`Файл ${version.filename}, ${formatBytes(version.size_bytes)}`}
      >
        <Button
          variant="quiet"
          size="small"
          onClick={() => void askToRemove()}
          disabled={remove.isPending}
        >
          <Trash2 size={16} aria-hidden /> Удалить
        </Button>
      </PageHeader>
      {remove.isError && <ErrorMessage>{describeError(remove.error)}</ErrorMessage>}
      {version.status === 'processing' && (
        <div role="status">
          <p className="mb-4 text-ash">Анализируем файл. Страница обновится сама.</p>
          <div className="skeleton h-80" />
        </div>
      )}
      {version.status === 'failed' && (
        <ErrorMessage>{version.error ?? 'Не удалось обработать файл.'}</ErrorMessage>
      )}
      {content.isError && <ErrorMessage>{describeError(content.error)}</ErrorMessage>}
      {content.data && (
        <>
          <Tabs label="Разделы датасета" tabs={TABS} />
          {tab === 'preparation' ? (
            <div ref={preparation} className="scroll-mt-20 space-y-12">
              <PreparationList datasetId={datasetId} projectId={dataset.data.project_id} />
              <PreparationForm
                datasetId={datasetId}
                profile={content.data.profile}
                // The result and the next step are above the long form.
                onPrepared={() => preparation.current?.scrollIntoView({ block: 'start' })}
              />
            </div>
          ) : (
            <DataOverview content={content.data} />
          )}
        </>
      )}
    </>
  )
}
