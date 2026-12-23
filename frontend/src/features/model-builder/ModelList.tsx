import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { Workflow } from 'lucide-react'
import { useId, useState } from 'react'
import { useNavigate, useSearchParams } from 'react-router'
import { Button } from '../../components/ui/Button'
import { EmptyState, LoadingList } from '../../components/ui/EmptyState'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { ItemList } from '../../components/ui/ItemList'
import { PageHeader } from '../../components/ui/PageHeader'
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
  const [params] = useSearchParams()
  const [creating, setCreating] = useState(params.has('new'))
  const models = useQuery({
    queryKey: ['models', { projectId }],
    queryFn: () => listModels(projectId),
  })
  const prepared = useQuery({
    queryKey: ['prepared-data', projectId],
    queryFn: () => listPreparedData(projectId),
    enabled: creating,
  })
  const isEmpty = models.data?.length === 0
  const createButton = <Button onClick={() => setCreating(true)}>Создать модель</Button>

  return (
    <>
      <PageHeader title="Модели">{!creating && !isEmpty && createButton}</PageHeader>
      {creating && prepared.isFetching && <LoadingList label="Ищем подготовленные данные" />}
      {creating && !prepared.isFetching && prepared.data && (
        <CreateForm
          projectId={projectId}
          prepared={prepared.data}
          onCancel={() => setCreating(false)}
        />
      )}
      {creating && prepared.isError && <ErrorMessage>{describeError(prepared.error)}</ErrorMessage>}

      {models.isPending && <LoadingList label="Загружаем модели" />}
      {models.isError && <ErrorMessage>{describeError(models.error)}</ErrorMessage>}
      {isEmpty && !creating && (
        <EmptyState
          icon={Workflow}
          title="Соберите свою первую сеть"
          text="Модель начинается с небольшой готовой сети, которая подходит под ваши данные. Её можно сразу обучать или менять: добавлять слои и нейроны, ставить активации."
        >
          {createButton}
        </EmptyState>
      )}
      {models.data && models.data.length > 0 && (
        <ItemList
          items={models.data.map(({ id, name, task, updated_at }) => ({
            id,
            to: `/models/${id}`,
            title: name,
            aside: `${task === 'classification' ? 'Классификация' : 'Регрессия'}, изменена ${dateFormat.format(new Date(updated_at))}`,
          }))}
        />
      )}
    </>
  )
}
