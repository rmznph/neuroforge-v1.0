import { zodResolver } from '@hookform/resolvers/zod'
import { useMutation } from '@tanstack/react-query'
import { LogOut } from 'lucide-react'
import { useState } from 'react'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { Field } from '../components/ui/Field'
import { PageHeader } from '../components/ui/PageHeader'
import { describeError } from '../services/api'
import { logout, updateProfile } from '../services/auth'
import { useSetPlace } from '../stores/place'
import { useSession } from '../stores/session'

const schema = z.object({
  name: z.string().trim().min(1, 'Введите имя').max(100, 'Не больше 100 символов'),
})

export function ProfilePage() {
  const user = useSession((state) => state.user)
  const isLocal = useSession((state) => state.isLocal)
  const [saved, setSaved] = useState(false)
  const leave = useMutation({ mutationFn: logout })
  useSetPlace({
    projectId: null,
    section: null,
    crumbs: [{ label: 'Проекты', to: '/' }, { label: 'Профиль' }],
  })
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
      <PageHeader title="Профиль" />
      <form onSubmit={submit} noValidate className="max-w-sm space-y-5">
        <Field
          label="Имя"
          autoComplete="name"
          error={errors.name?.message}
          {...register('name', { onChange: () => setSaved(false) })}
        />
        {!isLocal && (
          <Field label="Почта" value={user?.email ?? ''} readOnly hint="Почту изменить нельзя" />
        )}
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
      {/* On a wide screen the button is in the menu. */}
      {!isLocal && (
        <div className="mt-12 lg:hidden">
          <Button variant="secondary" onClick={() => leave.mutate()} disabled={leave.isPending}>
            <LogOut size={18} aria-hidden /> Выйти
          </Button>
          {leave.isError && (
            <div className="mt-3">
              <ErrorMessage>{describeError(leave.error)}</ErrorMessage>
            </div>
          )}
        </div>
      )}
    </>
  )
}
