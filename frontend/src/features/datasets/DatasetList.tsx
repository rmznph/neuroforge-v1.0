import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useRef } from 'react'
import { Link } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { ApiError, describeError } from '../../services/api'
import { listDatasets, uploadDataset } from '../../services/datasets'
import type { Dataset } from '../../types/dataset'
import { formatBytes, formatPlural, formatRows } from '../../utils/format'

function describeUploadError(error: unknown): string {
  if (error instanceof ApiError && error.status === 415 && error.detail) return error.detail
  return describeError(error, { 413: 'Файл слишком большой. Можно загрузить до 50 МБ.' })
}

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
  const queryClient = useQueryClient()
  const input = useRef<HTMLInputElement>(null)
  const queryKey = ['datasets', { projectId }]
  const datasets = useQuery({
    queryKey,
    queryFn: () => listDatasets(projectId),
    refetchInterval: ({ state }) =>
      state.data?.some(({ version }) => version.status === 'processing') ? 1000 : false,
  })
  const upload = useMutation({
    mutationFn: (file: File) => uploadDataset(projectId, file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey }),
  })

  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Датасеты</h2>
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
            if (file) upload.mutate(file)
          }}
        />
        <Button onClick={() => input.current?.click()} disabled={upload.isPending}>
          {upload.isPending ? 'Загружаем…' : 'Загрузить файл'}
        </Button>
      </div>

      {upload.isError && (
        <div className="mb-4">
          <ErrorMessage>{describeUploadError(upload.error)}</ErrorMessage>
        </div>
      )}
      {datasets.isPending && <p className="text-ash">Загружаем список…</p>}
      {datasets.isError && <ErrorMessage>{describeError(datasets.error)}</ErrorMessage>}
      {datasets.data?.length === 0 && (
        <p className="max-w-md text-ash">
          Загрузите таблицу в формате CSV, TSV, XLSX, JSON или NPZ до 50 МБ. Первая строка должна
          содержать названия столбцов.
        </p>
      )}
      {datasets.data && datasets.data.length > 0 && (
        <ul className="divide-y divide-seam/60 border-y border-seam/60">
          {datasets.data.map(({ id, name, version }) => (
            <li key={id}>
              <Link
                to={`/datasets/${id}`}
                className="flex flex-wrap items-baseline justify-between gap-x-6 px-2 py-4 hover:bg-plate"
              >
                <span className="min-w-0 truncate font-medium">{name}</span>
                <span className="text-sm text-ash">
                  <Summary version={version} />, {version.format.toUpperCase()},{' '}
                  {formatBytes(version.size_bytes)}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
