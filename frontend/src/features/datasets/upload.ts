import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { ApiError, describeError } from '../../services/api'
import { listDatasets, uploadDataset } from '../../services/datasets'

export const useDatasets = (projectId: string) =>
  useQuery({
    queryKey: ['datasets', { projectId }],
    queryFn: () => listDatasets(projectId),
    refetchInterval: ({ state }) =>
      state.data?.some(({ version }) => version.status === 'processing') ? 1000 : false,
  })

/** 150 iris flowers of three kinds. Enough for a first network, and it learns in seconds. */
export async function sampleFile(): Promise<File> {
  const response = await fetch('/samples/irises.csv')
  if (!response.ok) throw new Error('The sample is not available')
  return new File([await response.blob()], 'Ирисы.csv', { type: 'text/csv' })
}

/** Without a file it uploads the sample. */
export function useUpload(projectId: string) {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: async (file: File | 'sample') =>
      uploadDataset(projectId, file === 'sample' ? await sampleFile() : file),
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['datasets', { projectId }] }),
  })
}

export function describeUploadError(error: unknown): string {
  if (error instanceof ApiError && error.status === 415 && error.detail) return error.detail
  return describeError(error, { 413: 'Файл слишком большой. Можно загрузить до 50 МБ.' })
}
