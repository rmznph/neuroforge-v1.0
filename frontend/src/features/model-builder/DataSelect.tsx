import { Select } from '../../components/ui/Select'
import type { ModelData, PreparedData, Task } from '../../types/model'

const TASK_NAMES: Record<Task, string> = {
  classification: 'классификация',
  regression: 'регрессия',
}

const WITHOUT_DATA = [
  ['classification', 'Пока без данных, классификация'],
  ['regression', 'Пока без данных, регрессия'],
] as const

/** The value is the id of prepared data or, without data, the task. */
export const toModelData = (value: string): ModelData =>
  value === 'classification' || value === 'regression' ? { task: value } : { preparation_id: value }

type Props = {
  id?: string
  value: string
  options: PreparedData[]
  disabled?: boolean
  onChange: (value: string) => void
}

const time = new Intl.DateTimeFormat('ru', { dateStyle: 'short', timeStyle: 'short' })

export function DataSelect({ options, ...props }: Props) {
  return (
    <Select<string>
      {...props}
      options={[
        ...options.map(
          ({ id, dataset_name, target, task, created_at }) =>
            [
              id,
              `${dataset_name}: ${target}, ${TASK_NAMES[task]} (${time.format(new Date(created_at))})`,
            ] as const,
        ),
        ...WITHOUT_DATA,
      ]}
    />
  )
}
