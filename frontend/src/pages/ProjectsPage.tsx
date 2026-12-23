import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Workflow } from 'lucide-react'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../components/ui/Button'
import { EmptyState, LoadingList } from '../components/ui/EmptyState'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { ItemList } from '../components/ui/ItemList'
import { PageHeader } from '../components/ui/PageHeader'
import { LatestRuns, Totals, useDashboard } from '../features/dashboard/Dashboard'
import { sampleFile } from '../features/datasets/upload'
import { ProjectForm } from '../features/projects/ProjectForm'
import { describeError } from '../services/api'
import { uploadDataset } from '../services/datasets'
import { createProject, listProjects, type ProjectInput } from '../services/projects'
import { useSetPlace } from '../stores/place'

const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })

export function ProjectsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const projects = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const board = useDashboard()
  useSetPlace({ projectId: null, section: null, crumbs: [{ label: 'Проекты' }] })

  const create = async (values: ProjectInput) => {
    const project = await createProject(values)
    await queryClient.invalidateQueries({ queryKey: ['projects'] })
    await navigate(`/projects/${project.id}`)
  }
  const startSample = useMutation({
    mutationFn: async () => {
      // The file goes first: without it the project would be empty.
      const file = await sampleFile()
      const project = await createProject({
        name: 'Цветы ириса',
        description: 'Учебный проект: узнать вид ириса по размерам цветка.',
      })
      await uploadDataset(project.id, file)
      return project
    },
    onSuccess: async ({ id }) => {
      await queryClient.invalidateQueries({ queryKey: ['projects'] })
      await navigate(`/projects/${id}`)
    },
  })
  const isEmpty = projects.data?.length === 0

  return (
    <>
      <PageHeader title="Проекты">
        {!creating && !isEmpty && (
          <Button onClick={() => setCreating(true)}>Создать проект</Button>
        )}
      </PageHeader>

      {creating && (
        <section aria-label="Новый проект" className="mb-10">
          <ProjectForm submitLabel="Создать проект" onSubmit={create}>
            <Button variant="secondary" onClick={() => setCreating(false)}>
              Отмена
            </Button>
          </ProjectForm>
        </section>
      )}

      {projects.isPending && <LoadingList label="Загружаем проекты" />}
      {projects.isError && <ErrorMessage>{describeError(projects.error)}</ErrorMessage>}
      {isEmpty && !creating && (
        <EmptyState
          icon={Workflow}
          title="Обучите свою первую нейросеть"
          text="Возьмите пример: таблицу с размерами 150 цветков ириса. По шагам соберёте сеть, которая узнаёт вид цветка, и увидите, как она учится. Своя таблица тоже подойдёт."
        >
          <Button onClick={() => startSample.mutate()} disabled={startSample.isPending}>
            {startSample.isPending ? 'Готовим пример…' : 'Начать с примера'}
          </Button>
          <Button variant="secondary" onClick={() => setCreating(true)}>
            Создать пустой проект
          </Button>
        </EmptyState>
      )}
      {startSample.isError && (
        <div className="mt-4">
          <ErrorMessage>{describeError(startSample.error)}</ErrorMessage>
        </div>
      )}
      {projects.data && projects.data.length > 0 && (
        <ItemList
          items={projects.data.map((project) => ({
            id: project.id,
            to: `/projects/${project.id}`,
            title: project.name,
            note: project.description,
            aside: `Изменён ${dateFormat.format(new Date(project.updated_at))}`,
          }))}
        />
      )}
      {board && <LatestRuns board={board} />}
      {board && board.projects > 0 && <Totals board={board} />}
    </>
  )
}
