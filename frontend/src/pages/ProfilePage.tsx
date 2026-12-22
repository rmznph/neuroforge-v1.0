import { zodResolver } from '@hookform/resolvers/zod'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field } from '../components/ui/Field'
import { describeError } from '../services/api'
import { updateProfile } from '../services/auth'
import { useSession } from '../stores/session'

const schema = z.object({
  name: z.string().trim().min(1, 'Введите имя').max(100, 'Не больше 100 символов'),
})

export function ProfilePage() {
  const user = useSession((state) => state.user)
  const [saved, setSaved] = useState(false)
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(schema),
    defaultValues: { name: user?.name ?? '' },
  })
  const { errors, isSubmitting } = formState

  const submit = handleSubmit(async (values) => {
    try {
      await updateProfile(values)
      setSaved(true)
    } catch (error) {
      setError('root', { message: describeError(error) })
    }
  })

  return (
    <>
      <h1 className="mb-8 text-3xl font-bold">Профиль</h1>
      <form onSubmit={submit} noValidate className="max-w-sm space-y-5">
        <Field
          label="Имя"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name', { onChange: () => setSaved(false) })}
        />
        <Field label="Почта" value={user?.email ?? ''} readOnly hint="Почту изменить нельзя" />
        {errors.root && <ErrorMessage>{errors.root.message}</ErrorMessage>}
        <div className="flex items-center gap-4">
          <Button type="submit" disabled={isSubmitting}>
            Сохранить
          </Button>
          <span role="status" className="text-ash">
            {saved && 'Сохранено'}
          </span>
        </div>
      </form>
    </>
  )
}
