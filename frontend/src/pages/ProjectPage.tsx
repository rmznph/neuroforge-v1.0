import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Pencil, Trash2 } from 'lucide-react'
import { useState } from 'react'
import { useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { confirm } from '../components/ui/Confirm'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { PageHeader } from '../components/ui/PageHeader'
import { RunList } from '../features/dashboard/Dashboard'
import { DatasetList } from '../features/datasets/DatasetList'
import { describeUploadError, useDatasets, useUpload } from '../features/datasets/upload'
import { ModelList } from '../features/model-builder/ModelList'
import { ProjectForm } from '../features/projects/ProjectForm'
import { ProjectPath } from '../features/projects/ProjectPath'
import { SavedModelList } from '../features/registry/SavedModelList'
import { isActive } from '../features/training/labels'
import { describeError } from '../services/api'
import { listModels, listPreparedData } from '../services/models'
import { deleteProject, getProject, updateProject, type ProjectInput } from '../services/projects'
import { listSavedModels } from '../services/registry'
import { listProjectRuns } from '../services/training'
import { useSetPlace, type Section } from '../stores/place'

const SHOWN_RUNS = 5

const TITLES: Partial<Record<Section, string>> = {
  data: 'Данные',
  models: 'Модели',
  saved: 'Обученные модели',
}
const LISTS = { data: DatasetList, models: ModelList, saved: SavedModelList }

/** A section of a project with one list. */
export function ProjectSectionPage({ section }: { section: keyof typeof LISTS }) {
  const { projectId = '' } = useParams()
  useSetPlace({ projectId, section, crumbs: [] }, TITLES[section])
  const List = LISTS[section]
  return <List key={projectId} projectId={projectId} />
}

function useProjectState(projectId: string) {
  const datasets = useDatasets(projectId)
  const prepared = useQuery({
    queryKey: ['prepared-data', projectId],
    queryFn: () => listPreparedData(projectId),
  })
  const models = useQuery({
    queryKey: ['models', { projectId }],
    queryFn: () => listModels(projectId),
  })
  const runs = useQuery({
    queryKey: ['runs', { projectId }],
    queryFn: () => listProjectRuns(projectId),
    refetchInterval: ({ state }) => (state.data?.some(isActive) ? 3000 : false),
  })
  const saved = useQuery({
    queryKey: ['saved-models', { projectId }],
    queryFn: () => listSavedModels(projectId),
  })
  const error = datasets.error ?? prepared.error ?? models.error ?? runs.error ?? saved.error
  const state = datasets.data &&
    prepared.data &&
    models.data &&
    runs.data &&
    saved.data && {
      datasets: datasets.data,
      prepared: prepared.data,
      models: models.data,
      runs: runs.data,
      saved: saved.data,
    }
  return { state, error }
}

export function ProjectPage() {
  const { projectId = '' } = useParams()
  // Another project must not inherit the open form.
  return <Overview key={projectId} projectId={projectId} />
}

function Overview({ projectId }: { projectId: string }) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const queryKey = ['projects', projectId]
  const project = useQuery({ queryKey, queryFn: () => getProject(projectId) })
  const { state, error } = useProjectState(projectId)
  const upload = useUpload(projectId)
  useSetPlace({ projectId, section: 'overview', crumbs: [] }, project.data?.name)

  const remove = useMutation({
    mutationFn: () => deleteProject(projectId),
    onSuccess: async () => {
      await navigate('/')
      queryClient.removeQueries({ queryKey })
      await queryClient.invalidateQueries({ queryKey: ['projects'], exact: true })
    },
  })

  const save = async (values: ProjectInput) => {
    queryClient.setQueryData(queryKey, await updateProject(projectId, values))
    setEditing(false)
    await queryClient.invalidateQueries({ queryKey: ['projects'], exact: true })
  }

  if (project.isError) {
    const notFound = 'Такого проекта нет. Возможно, его удалили.'
    return (
      <ErrorMessage>{describeError(project.error, { 404: notFound, 422: notFound })}</ErrorMessage>
    )
  }
  if (project.isPending) {
    return (
      <div role="status" aria-label="Загружаем проект">
        <div className="skeleton mb-8 h-9 w-64" />
        <div className="skeleton h-72" />
      </div>
    )
  }

  const { name, description } = project.data

  if (editing) {
    return (
      <>
        <PageHeader title="Изменение проекта" />
        <ProjectForm initial={{ name, description }} submitLabel="Сохранить" onSubmit={save}>
          <Button variant="secondary" onClick={() => setEditing(false)}>
            Отмена
          </Button>
        </ProjectForm>
      </>
    )
  }

  const askToRemove = async () => {
    const isAgreed = await confirm({
      title: `Удалить проект «${name}»?`,
      text: 'Вместе с ним пропадут все данные, модели и запуски. Восстановить их не получится.',
      action: 'Удалить проект',
    })
    if (isAgreed) remove.mutate()
  }

  return (
    <>
      <PageHeader
        title={name}
        text={description && <p className="whitespace-pre-line">{description}</p>}
      >
        <Button variant="quiet" size="small" onClick={() => setEditing(true)}>
          <Pencil size={16} aria-hidden /> Изменить
        </Button>
        <Button
          variant="quiet"
          size="small"
          onClick={() => void askToRemove()}
          disabled={remove.isPending}
        >
          <Trash2 size={16} aria-hidden /> Удалить
        </Button>
      </PageHeader>
      {(remove.error ?? error) && (
        <div className="mb-6">
          <ErrorMessage>{describeError(remove.error ?? error)}</ErrorMessage>
        </div>
      )}
      {!state && !error && <div role="status" aria-label="Загружаем" className="skeleton h-72" />}
      {state && (
        <>
          <ProjectPath projectId={projectId} state={state}>
            <Button
              variant="secondary"
              onClick={() => upload.mutate('sample')}
              disabled={upload.isPending}
            >
              {upload.isPending ? 'Загружаем…' : 'Взять пример'}
            </Button>
          </ProjectPath>
          {upload.isError && (
            <div className="mt-4">
              <ErrorMessage>{describeUploadError(upload.error)}</ErrorMessage>
            </div>
          )}
          <RunList title="Последние запуски" runs={state.runs.slice(0, SHOWN_RUNS)} />
        </>
      )}
    </>
  )
}
