import { Database, Upload } from 'lucide-react'
import { useRef } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState, LoadingList } from '../../components/ui/EmptyState'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { ItemList } from '../../components/ui/ItemList'
import { PageHeader } from '../../components/ui/PageHeader'
import { describeError } from '../../services/api'
import type { Dataset } from '../../types/dataset'
import { formatBytes, formatPlural, formatRows } from '../../utils/format'
import { describeUploadError, useDatasets, useUpload } from './upload'

function Summary({ version }: { version: Dataset['version'] }) {
  if (version.status === 'processing') return <>Анализируем…</>
  if (version.status === 'failed') return <span className="text-alarm">Не удалось обработать</span>
  return (
    <>
      {formatRows(version.row_count ?? 0)},{' '}
      {formatPlural(version.column_count ?? 0, 'столбец', 'столбца', 'столбцов')}
    </>
  )
}

export function DatasetList({ projectId }: { projectId: string }) {
  const navigate = useNavigate()
  const input = useRef<HTMLInputElement>(null)
  const datasets = useDatasets(projectId)
  const upload = useUpload(projectId)
  const start = (file: File | 'sample') =>
    upload.mutate(file, { onSuccess: ({ id }) => navigate(`/datasets/${id}`) })
  const isEmpty = datasets.data?.length === 0

  const uploadButton = (
    <Button onClick={() => input.current?.click()} disabled={upload.isPending}>
      <Upload size={18} aria-hidden /> {upload.isPending ? 'Загружаем…' : 'Загрузить файл'}
    </Button>
  )
  return (
    <>
      <PageHeader title="Данные">{!isEmpty && uploadButton}</PageHeader>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Файл датасета"
        accept=".csv,.tsv,.xlsx,.json,.npz"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Cleared so that the same file can be chosen again.
          event.target.value = ''
          if (file) start(file)
        }}
      />
      {upload.isError && (
        <div className="mb-6">
          <ErrorMessage>{describeUploadError(upload.error)}</ErrorMessage>
        </div>
      )}
      {datasets.isPending && <LoadingList label="Загружаем данные" />}
      {datasets.isError && <ErrorMessage>{describeError(datasets.error)}</ErrorMessage>}
      {isEmpty && (
        <EmptyState
          icon={Database}
          title="На чём будет учиться сеть?"
          text="Загрузите таблицу CSV, TSV, XLSX, JSON или NPZ до 50 МБ. В первой строке должны быть названия столбцов, а один из столбцов должен содержать ответы, которые сеть научится угадывать."
        >
          {uploadButton}
          <Button
            variant="secondary"
            onClick={() => start('sample')}
            disabled={upload.isPending}
          >
            Взять пример
          </Button>
        </EmptyState>
      )}
      {datasets.data && datasets.data.length > 0 && (
        <ItemList
          items={datasets.data.map(({ id, name, version }) => ({
            id,
            to: `/datasets/${id}`,
            title: name,
            aside: (
              <>
                <Summary version={version} />, {version.format.toUpperCase()},{' '}
                {formatBytes(version.size_bytes)}
              </>
            ),
          }))}
        />
      )}
    </>
  )
}
