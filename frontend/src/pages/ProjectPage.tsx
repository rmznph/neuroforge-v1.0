import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate, useParams } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { DatasetList } from '../features/datasets/DatasetList'
import { ModelList } from '../features/model-builder/ModelList'
import { ProjectForm } from '../features/projects/ProjectForm'
import { SavedModelList } from '../features/registry/SavedModelList'
import { describeError } from '../services/api'
import { deleteProject, getProject, updateProject, type ProjectInput } from '../services/projects'

export function ProjectPage() {
  const { projectId = '' } = useParams()
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [editing, setEditing] = useState(false)
  const queryKey = ['projects', projectId]
  const project = useQuery({ queryKey, queryFn: () => getProject(projectId) })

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

  if (project.isPending) return <p className="text-ash">Загружаем проект…</p>
  if (project.isError) {
    const notFound = 'Такого проекта нет. Возможно, его удалили.'
    return (
      <ErrorMessage>{describeError(project.error, { 404: notFound, 422: notFound })}</ErrorMessage>
    )
  }

  const { name, description } = project.data

  if (editing) {
    return (
      <>
        <h1 className="mb-8 text-3xl font-bold">Изменение проекта</h1>
        <ProjectForm initial={{ name, description }} submitLabel="Сохранить" onSubmit={save}>
          <Button variant="secondary" onClick={() => setEditing(false)}>
            Отмена
          </Button>
        </ProjectForm>
      </>
    )
  }

  const confirmRemoval = () => {
    if (window.confirm(`Удалить проект «${name}» со всеми данными и моделями? Восстановить его не получится.`)) remove.mutate()
  }

  return (
    <>
      <h1 className="text-3xl font-bold wrap-anywhere">{name}</h1>
      {description && (
        <p className="mt-3 max-w-prose whitespace-pre-line text-ash wrap-anywhere">{description}</p>
      )}
      <div className="mt-6 flex flex-wrap gap-3">
        <Link
          to={`/projects/${projectId}/experiments`}
          className="rounded-md border border-seam px-4 py-2 font-medium hover:bg-plate"
        >
          Эксперименты
        </Link>
        <Button variant="secondary" onClick={() => setEditing(true)}>
          Изменить
        </Button>
        <Button variant="danger" onClick={confirmRemoval} disabled={remove.isPending}>
          Удалить проект
        </Button>
      </div>
      {remove.isError && (
        <div className="mt-4">
          <ErrorMessage>{describeError(remove.error)}</ErrorMessage>
        </div>
      )}
      <DatasetList projectId={projectId} />
      <ModelList projectId={projectId} />
      <SavedModelList projectId={projectId} />
    </>
  )
}
