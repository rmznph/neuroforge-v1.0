import { zodResolver } from '@hookform/resolvers/zod'
import { useForm } from 'react-hook-form'
import { z } from 'zod'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { describeError } from '../../services/api'
import { login, register as createAccount } from '../../services/auth'

const email = z.email('Введите почту в формате name@example.com')

const loginSchema = z.object({
  name: z.string(),
  email,
  password: z.string().min(1, 'Введите пароль'),
})

const registerSchema = z.object({
  name: z.string().trim().min(1, 'Введите имя').max(100, 'Не больше 100 символов'),
  email,
  password: z.string().min(8, 'Не меньше 8 символов').max(128, 'Не больше 128 символов'),
})

export function AuthForm({ mode }: { mode: 'login' | 'register' }) {
  const isLogin = mode === 'login'
  const { register, handleSubmit, setError, formState } = useForm({
    resolver: zodResolver(isLogin ? loginSchema : registerSchema),
    defaultValues: { name: '', email: '', password: '' },
  })
  const { errors, isSubmitting } = formState

  const submit = handleSubmit(async (values) => {
    try {
      if (isLogin) await login({ email: values.email, password: values.password })
      else await createAccount(values)
    } catch (error) {
      setError('root', {
        message: describeError(error, {
          401: 'Неверная почта или пароль.',
          409: 'Эта почта уже зарегистрирована. Войдите или укажите другую.',
        }),
      })
    }
  })

  return (
    <form onSubmit={submit} noValidate className="space-y-5">
      {!isLogin && (
        <Field label="Имя" autoComplete="name" error={errors.name?.message} {...register('name')} />
      )}
      <Field
        label="Почта"
        type="email"
        autoComplete="email"
        error={errors.email?.message}
        {...register('email')}
      />
      <Field
        label="Пароль"
        type="password"
        autoComplete={isLogin ? 'current-password' : 'new-password'}
        hint={isLogin ? undefined : 'Не меньше 8 символов'}
        error={errors.password?.message}
        {...register('password')}
      />
      {errors.root && <ErrorMessage>{errors.root.message}</ErrorMessage>}
      <Button type="submit" disabled={isSubmitting}>
        {isLogin ? 'Войти' : 'Создать аккаунт'}
      </Button>
    </form>
  )
}
