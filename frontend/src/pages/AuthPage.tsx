import { lazy, Suspense } from 'react'
import { Link } from 'react-router'
import { Logo } from '../components/Logo'
import { AuthForm } from '../features/auth/AuthForm'

const TrainingReplay = lazy(async () => ({
  default: (await import('../features/auth/TrainingReplay')).TrainingReplay,
}))

const isWideScreen = () => window.matchMedia('(min-width: 64rem)').matches

export function AuthPage({ mode }: { mode: 'login' | 'register' }) {
  const isLogin = mode === 'login'
  return (
    <div className="grid min-h-dvh lg:grid-cols-[26rem_minmax(0,1fr)]">
      <main className="flex flex-col justify-center px-6 py-12 sm:px-12">
        <div className="mx-auto w-full max-w-sm">
          <p className="flex items-center gap-3 text-2xl font-bold">
            <Logo size={34} /> Neuroforge
          </p>
          <p className="mt-3 text-ash">
            Соберите нейросеть из блоков, обучите её на своей таблице и посмотрите, как она думает.
          </p>
          <h1 className="mt-10 mb-6 text-xl font-semibold">
            {isLogin ? 'Вход' : 'Создание аккаунта'}
          </h1>
          <AuthForm key={mode} mode={mode} />
          <p className="mt-8 text-ash">
            {isLogin ? 'Ещё нет аккаунта?' : 'Уже есть аккаунт?'}{' '}
            <Link
              to={isLogin ? '/register' : '/login'}
              className="text-teal underline underline-offset-4"
            >
              {isLogin ? 'Создать' : 'Войти'}
            </Link>
          </p>
        </div>
      </main>
      <div className="hidden overflow-hidden border-l border-seam/50 bg-ink p-8 lg:block">
        {isWideScreen() && (
          <Suspense>
            <TrainingReplay />
          </Suspense>
        )}
      </div>
    </div>
  )
}
