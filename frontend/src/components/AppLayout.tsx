import { useMutation, useQuery } from '@tanstack/react-query'
import {
  BrainCircuit,
  ChevronRight,
  CircleQuestionMark,
  Database,
  FlaskConical,
  FolderOpen,
  LogOut,
  Route,
  User,
  Workflow,
  type LucideIcon,
} from 'lucide-react'
import { Link, Outlet, ScrollRestoration, useLocation, useMatches } from 'react-router'
import { HelpPanel } from '../features/help/HelpPanel'
import { TourHost, TourInvite } from '../features/help/Tour'
import { GUIDES, guideFor, useHelp } from '../features/help/help'
import { logout } from '../services/auth'
import { getProject } from '../services/projects'
import { usePlace, type Section } from '../stores/place'
import { useSession } from '../stores/session'
import { Logo } from './Logo'
import { ConfirmHost } from './ui/Confirm'

const SECTIONS: [section: Section, path: string, name: string, icon: LucideIcon][] = [
  ['overview', '', 'Обзор', Route],
  ['data', '/data', 'Данные', Database],
  ['models', '/models', 'Модели', Workflow],
  ['experiments', '/experiments', 'Эксперименты', FlaskConical],
  ['saved', '/saved', 'Обученные', BrainCircuit],
]

type ItemProps = { to: string; name: string; icon: LucideIcon; isActive: boolean }

function NavItem({ to, name, icon: Icon, isActive }: ItemProps) {
  return (
    <Link
      to={to}
      aria-current={isActive ? 'page' : undefined}
      className={`press flex min-w-0 flex-auto flex-col items-center gap-1 rounded-xl px-0.5 py-2 text-[11px] leading-tight font-medium lg:flex-none ${isActive ? 'bg-raise text-chalk' : 'text-ash hover:bg-raise/60 hover:text-chalk'}`}
    >
      <Icon size={21} strokeWidth={1.8} aria-hidden className={isActive ? 'text-teal' : ''} />
      <span className="max-w-full truncate">{name}</span>
    </Link>
  )
}

function useProjectName(projectId: string | null) {
  return useQuery({
    queryKey: ['projects', projectId],
    queryFn: () => getProject(projectId ?? ''),
    enabled: projectId !== null,
    staleTime: 60_000,
  }).data?.name
}

function Breadcrumbs() {
  const { projectId, section, crumbs } = usePlace()
  const name = useProjectName(projectId)
  const current = SECTIONS.find(([key]) => key === section)
  const items = [
    ...(projectId
      ? [
          { label: 'Проекты', to: '/' },
          { label: name ?? 'Проект', to: `/projects/${projectId}` },
          ...(current && section !== 'overview'
            ? [{ label: current[2], to: `/projects/${projectId}${current[1]}` }]
            : []),
        ]
      : []),
    ...crumbs,
  ]
  return (
    <nav aria-label="Где вы находитесь" className="min-w-0 flex-1">
      <ol className="flex min-w-0 items-center gap-1 text-sm">
        {items.map(({ label, to }, index) => {
          const isLast = index === items.length - 1
          const isNear = index === items.length - 2
          // On a phone there is room only for the page and the one above it.
          const wide = items.length > 4 ? 'hidden xl:flex' : 'hidden sm:flex'
          return (
            <li
              key={`${index}${label}`}
              className={`min-w-0 items-center gap-1 sm:max-w-52 ${isLast ? 'flex sm:shrink-0' : isNear ? 'flex max-sm:max-w-[45%] max-sm:shrink-0' : wide}`}
            >
              {index > 0 && (
                <ChevronRight
                  size={14}
                  aria-hidden
                  className={`shrink-0 text-ash/60 ${!isNear ? '' : items.length > 4 ? 'hidden xl:block' : 'hidden sm:block'}`}
                />
              )}
              {isLast || !to ? (
                <span
                  aria-current={isLast ? 'page' : undefined}
                  title={label}
                  className="truncate font-medium"
                >
                  {label}
                </span>
              ) : (
                <Link
                  to={to}
                  title={label}
                  className="truncate rounded py-1 text-ash hover:text-chalk"
                >
                  {label}
                </Link>
              )}
            </li>
          )
        })}
      </ol>
    </nav>
  )
}

export function AppLayout() {
  const user = useSession((state) => state.user)
  const isLocal = useSession((state) => state.isLocal)
  const { projectId, section } = usePlace()
  const { pathname } = useLocation()
  // Editors need the whole width of the window.
  const isWide = useMatches().some(
    ({ handle }) => (handle as { isWide?: boolean } | undefined)?.isWide,
  )
  const leave = useMutation({ mutationFn: logout })
  const isProfile = pathname === '/profile'
  const { tour } = GUIDES[guideFor(pathname, section)]

  const sections = projectId
    ? SECTIONS.map(([key, path, name, icon]) => (
        <NavItem
          key={key}
          to={`/projects/${projectId}${path}`}
          name={name}
          icon={icon}
          isActive={!isProfile && section === key}
        />
      ))
    : null

  return (
    <div className="min-h-dvh lg:pl-26">
      <a
        href="#main"
        className="sr-only z-50 rounded-lg bg-teal px-4 py-2 text-ink focus:not-sr-only focus:fixed focus:top-2 focus:left-2"
      >
        К содержанию
      </a>
      <header className="fixed inset-y-0 left-0 z-20 hidden w-26 flex-col gap-1 overflow-y-auto border-r border-seam/50 bg-plate px-1.5 py-3 lg:flex">
        <Link to="/" aria-label="Neuroforge, на главную" className="mx-auto mb-3 rounded-lg p-2">
          <Logo size={30} />
        </Link>
        <nav aria-label="Разделы" className="flex flex-col gap-1">
          <NavItem to="/" name="Проекты" icon={FolderOpen} isActive={pathname === '/'} />
          {sections && <span className="mx-4 my-2 border-t border-seam/60" />}
          {sections}
        </nav>
        <div className="mt-auto flex flex-col gap-1 pt-4">
          <NavItem to="/profile" name={user?.name ?? ''} icon={User} isActive={isProfile} />
          {!isLocal && (
            <button
              type="button"
              onClick={() => leave.mutate()}
              disabled={leave.isPending}
              className="press flex flex-col items-center gap-1 rounded-xl px-1 py-2 text-[11px] leading-tight font-medium text-ash hover:bg-raise/60 hover:text-chalk"
            >
              <LogOut size={21} strokeWidth={1.8} aria-hidden />
              {leave.isError ? 'Не вышло, повторить' : 'Выйти'}
            </button>
          )}
        </div>
      </header>

      <div className="sticky top-0 z-10 flex h-14 items-center gap-3 border-b border-seam/50 bg-ground px-4 lg:px-6">
        <Link to="/" aria-label="Neuroforge, на главную" className="lg:hidden">
          <Logo />
        </Link>
        <Breadcrumbs />
        {tour && <TourInvite key={tour} tour={tour} className="hidden lg:flex" />}
        <button
          type="button"
          onClick={() => useHelp.setState({ isOpen: true })}
          className="press flex shrink-0 items-center gap-2 rounded-lg px-3 py-1.5 text-sm font-medium text-ash hover:bg-raise hover:text-chalk"
        >
          <CircleQuestionMark size={18} aria-hidden />
          <span className="max-sm:sr-only">Подсказки</span>
        </button>
        <Link
          to="/profile"
          aria-label="Профиль"
          className="grid size-9 place-items-center rounded-lg text-ash hover:bg-raise lg:hidden"
        >
          <User size={20} aria-hidden />
        </Link>
      </div>

      {tour && (
        <TourInvite
          key={tour}
          tour={tour}
          className="flex border-b border-seam/50 bg-plate px-4 py-2 lg:hidden"
        />
      )}

      <main
        id="main"
        tabIndex={-1}
        className={`outline-none ${isWide ? (sections ? 'max-lg:pb-20' : '') : `mx-auto max-w-5xl px-4 pt-8 lg:px-8 lg:pt-10 ${sections ? 'pb-28 lg:pb-16' : 'pb-16'}`}`}
      >
        <Outlet />
      </main>

      {sections && (
        <nav
          aria-label="Разделы проекта"
          className="fixed inset-x-0 bottom-0 z-20 flex gap-0.5 border-t border-seam/60 bg-plate px-1 pt-1 pb-[max(0.25rem,env(safe-area-inset-bottom))] lg:hidden"
        >
          {sections}
        </nav>
      )}
      <HelpPanel />
      <TourHost />
      <ConfirmHost />
      <ScrollRestoration />
    </div>
  )
}
