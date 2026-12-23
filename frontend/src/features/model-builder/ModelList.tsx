import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { useId, useState } from 'react'
import { Link, useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { describeError } from '../../services/api'
import { createModel, listModels, listPreparedData } from '../../services/models'
import type { PreparedData } from '../../types/model'
import { DataSelect, toModelData } from './DataSelect'

const dateFormat = new Intl.DateTimeFormat('ru', { dateStyle: 'medium' })

type FormProps = { projectId: string; prepared: PreparedData[]; onCancel: () => void }

function CreateForm({ projectId, prepared, onCancel }: FormProps) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const selectId = useId()
  const [name, setName] = useState('')
  const [data, setData] = useState(prepared[0]?.id ?? 'classification')
  const create = useMutation({
    mutationFn: () =>
      createModel({ project_id: projectId, name: name.trim(), ...toModelData(data) }),
    onSuccess: async (model) => {
      await queryClient.invalidateQueries({ queryKey: ['models'] })
      await navigate(`/models/${model.id}`)
    },
  })

  return (
    <form
      className="mb-8 max-w-lg space-y-5"
      onSubmit={(event) => {
        event.preventDefault()
        create.mutate()
      }}
    >
      <Field
        label="Название модели"
        autoFocus
        required
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div>
        <label htmlFor={selectId} className="mb-1.5 block text-sm font-medium">
          Данные
        </label>
        <DataSelect id={selectId} value={data} options={prepared} onChange={setData} />
        {prepared.length === 0 && (
          <p className="mt-1.5 text-sm text-ash">
            Подготовьте датасет, чтобы вход и выход сети подобрались сами.
          </p>
        )}
      </div>
      {create.isError && (
        <ErrorMessage>
          {describeError(create.error, { 409: 'Этих данных уже нет. Обновите страницу.' })}
        </ErrorMessage>
      )}
      <div className="flex gap-3">
        <Button type="submit" disabled={!name.trim() || create.isPending}>
          Создать модель
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  )
}

export function ModelList({ projectId }: { projectId: string }) {
  const [creating, setCreating] = useState(false)
  const models = useQuery({
    queryKey: ['models', { projectId }],
    queryFn: () => listModels(projectId),
  })
  const prepared = useQuery({
    queryKey: ['prepared-data', projectId],
    queryFn: () => listPreparedData(projectId),
    enabled: creating,
  })

  return (
    <section className="mt-12">
      <div className="mb-4 flex flex-wrap items-center justify-between gap-4">
        <h2 className="text-xl font-semibold">Модели</h2>
        {!creating && <Button onClick={() => setCreating(true)}>Создать модель</Button>}
      </div>
      {creating && prepared.isFetching && <p className="mb-8 text-ash">Ищем данные…</p>}
      {creating && !prepared.isFetching && prepared.data && (
        <CreateForm
          projectId={projectId}
          prepared={prepared.data}
          onCancel={() => setCreating(false)}
        />
      )}
      {creating && prepared.isError && <ErrorMessage>{describeError(prepared.error)}</ErrorMessage>}

      {models.isPending && <p className="text-ash">Загружаем список…</p>}
      {models.isError && <ErrorMessage>{describeError(models.error)}</ErrorMessage>}
      {models.data?.length === 0 && !creating && (
        <p className="max-w-md text-ash">
          Модель начинается с небольшой готовой сети, которую можно менять как угодно.
        </p>
      )}
      {models.data && models.data.length > 0 && (
        <ul className="divide-y divide-seam/60 border-y border-seam/60">
          {models.data.map(({ id, name, task, updated_at }) => (
            <li key={id}>
              <Link
                to={`/models/${id}`}
                className="flex flex-wrap items-baseline justify-between gap-x-6 px-2 py-4 hover:bg-plate"
              >
                <span className="min-w-0 truncate font-medium">{name}</span>
                <span className="text-sm text-ash">
                  {task === 'classification' ? 'Классификация' : 'Регрессия'}, изменена{' '}
                  {dateFormat.format(new Date(updated_at))}
                </span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
