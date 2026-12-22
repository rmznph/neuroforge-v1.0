import { Link } from 'react-router'
import { AuthForm } from '../features/auth/AuthForm'
import { NetworkDrawing } from '../features/auth/NetworkDrawing'

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isLogin = mode === 'login'
  return (
    <div className="grid min-h-dvh lg:grid-cols-[minmax(26rem,2fr)_3fr]">
      <main className="flex flex-col justify-center px-6 py-12 sm:px-14">
        <div className="w-full max-w-sm">
          <p className="text-4xl font-bold tracking-tight">Neuroforge</p>
          <p className="mt-2 text-ash">Собирайте, обучайте и сравнивайте нейросети.</p>
          <h1 className="mt-12 mb-6 text-xl font-semibold">
            {isLogin ? 'Вход' : 'Создание аккаунта'}
          </h1>
          <AuthForm key={mode} mode={mode} />
          <p className="mt-8 text-ash">
            {isLogin ? 'Ещё нет аккаунта?' : 'Уже есть аккаунт?'}{' '}
            <Link to={isLogin ? '/register' : '/login'} className="text-straw underline">
              {isLogin ? 'Создать' : 'Войти'}
            </Link>
          </p>
        </div>
      </main>
      <div className="hidden items-center justify-center bg-plate p-12 lg:flex">
        <NetworkDrawing />
      </div>
    </div>
  )
}
