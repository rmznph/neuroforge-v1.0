import { zodResolver } from '@hookform/resolvers/zod'
import type { ReactNode } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { describeError } from '../../services/api'
import type { ProjectInput } from '../../services/projects'

const schema = z.object({
  name: z.string().trim().min(1, 'Введите название').max(100, 'Не больше 100 символов'),
  description: z.string().trim().max(2000, 'Не больше 2000 символов'),
})

type Props = {
  initial?: ProjectInput
  submitLabel: string
  onSubmit: (values: ProjectInput) => Promise<unknown>
  /** Extra buttons next to the submit button. */
  children?: ReactNode
}

export function ProjectForm({ initial, submitLabel, onSubmit, children }: Props) {
  const { register, handleSubmit, setError, formState } = useForm<ProjectInput>({
    resolver: zodResolver(schema),
    defaultValues: initial ?? { name: '', description: '' },
  })
  const { errors, isSubmitting } = formState

  const submit = handleSubmit(async (values) => {
    try {
      await onSubmit(values)
    } catch (error) {
      setError('root', { message: describeError(error, { 404: 'Этот проект уже удалён.' }) })
    }
  })

  return (
    <form onSubmit={submit} noValidate className="max-w-lg space-y-5">
      <Field label="Название" autoFocus error={errors.name?.message} {...register('name')} />
      <Field
        label="Описание"
        multiline
        hint="Необязательно"
        error={errors.description?.message}
        {...register('description')}
      />
      {errors.root && <ErrorMessage>{errors.root.message}</ErrorMessage>}
      <div className="flex gap-3">
        <Button type="submit" disabled={isSubmitting}>
          {submitLabel}
        </Button>
        {children}
      </div>
    </form>
  )
}
