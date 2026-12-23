import { useMutation } from '@tanstack/react-query'
import { Link, NavLink, Outlet, useMatches } from 'react-router'
import { logout } from '../services/auth'
import { useSession } from '../stores/session'

const linkClass = ({ isActive }: { isActive: boolean }) =>
  isActive ? 'text-chalk' : 'text-ash hover:text-chalk'

export function AppLayout() {
  const user = useSession((state) => state.user)
  // Editors need the whole width of the window.
  const isWide = useMatches().some(
    ({ handle }) => (handle as { isWide?: boolean } | undefined)?.isWide,
  )
  const leave = useMutation({ mutationFn: logout })

  return (
    <div className="min-h-dvh">
      <header className="border-b border-seam/60">
        <div
          className={`mx-auto flex flex-wrap items-center gap-x-6 gap-y-2 px-5 py-4 ${isWide ? '' : 'max-w-5xl'}`}
        >
          <Link to="/" className="text-lg font-bold">
            Neuroforge
          </Link>
          <nav className="flex min-w-0 flex-1 gap-6">
            <NavLink to="/" end className={linkClass}>
              Проекты
            </NavLink>
            <NavLink to="/profile" className={(state) => `truncate ${linkClass(state)}`}>
              {user?.name}
            </NavLink>
          </nav>
          <button
            type="button"
            onClick={() => leave.mutate()}
            disabled={leave.isPending}
            className="text-ash hover:text-chalk"
          >
            {leave.isError ? 'Не удалось выйти, повторить' : 'Выйти'}
          </button>
        </div>
      </header>
      <main className={isWide ? '' : 'mx-auto max-w-5xl px-5 py-10'}>
        <Outlet />
      </main>
    </div>
  )
}
