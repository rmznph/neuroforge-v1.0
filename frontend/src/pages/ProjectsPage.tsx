import { useQuery, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { LatestRuns, Totals, useDashboard } from '../features/dashboard/Dashboard'
import { ProjectForm } from '../features/projects/ProjectForm'
import { describeError } from '../services/api'
import { createProject, listProjects, type ProjectInput } from '../services/projects'

const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })

export function ProjectsPage() {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [creating, setCreating] = useState(false)
  const projects = useQuery({ queryKey: ['projects'], queryFn: listProjects })
  const board = useDashboard()

  const create = async (values: ProjectInput) => {
    const project = await createProject(values)
    await queryClient.invalidateQueries({ queryKey: ['projects'] })
    await navigate(`/projects/${project.id}`)
  }

  return (
    <>
      <div className="mb-8 flex flex-wrap items-center justify-between gap-4">
        <h1 className="text-3xl font-bold">Проекты</h1>
        {!creating && <Button onClick={() => setCreating(true)}>Создать проект</Button>}
      </div>

      {creating && (
        <section aria-label="Новый проект" className="mb-10">
          <ProjectForm submitLabel="Создать проект" onSubmit={create}>
            <Button variant="secondary" onClick={() => setCreating(false)}>
              Отмена
            </Button>
          </ProjectForm>
        </section>
      )}

      {board && board.projects > 0 && <Totals board={board} />}
      {projects.isPending && <p className="text-ash">Загружаем проекты…</p>}
      {projects.isError && <ErrorMessage>{describeError(projects.error)}</ErrorMessage>}
      {projects.data?.length === 0 && !creating && (
        <p className="max-w-md text-ash">
          Здесь появятся ваши проекты. В проекте хранятся данные, архитектуры сетей и запуски
          обучения.
        </p>
      )}
      {projects.data && projects.data.length > 0 && (
        <ul className="divide-y divide-seam/60 border-y border-seam/60">
          {projects.data.map((project) => (
            <li key={project.id}>
              <Link
                to={`/projects/${project.id}`}
                className="flex items-baseline justify-between gap-6 px-2 py-4 hover:bg-plate"
              >
                <span className="min-w-0">
                  <span className="block truncate font-medium">{project.name}</span>
                  {project.description && (
                    <span className="block truncate text-sm text-ash">{project.description}</span>
                  )}
                </span>
                <span className="shrink-0 text-sm text-ash">
                  Изменён {dateFormat.format(new Date(project.updated_at))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      {board && <LatestRuns board={board} />}
    </>
  )
}
