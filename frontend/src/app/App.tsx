import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { createBrowserRouter, Navigate, RouterProvider } from 'react-router'
import { AppLayout } from '../components/AppLayout'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { AuthPage } from '../pages/AuthPage'
import { ComparePage } from '../pages/ComparePage'
import { DatasetPage } from '../pages/DatasetPage'
import { ExperimentsPage } from '../pages/ExperimentsPage'
import { ProfilePage } from '../pages/ProfilePage'
import { ProjectPage, ProjectSectionPage } from '../pages/ProjectPage'
import { ProjectsPage } from '../pages/ProjectsPage'
import { TrainingPage } from '../pages/TrainingPage'
import { ApiError, describeError, refreshSession } from '../services/api'
import { useSession } from '../stores/session'

const createQueryClient = () =>
  new QueryClient({
    defaultOptions: {
      queries: {
        // A 4xx answer will not change on retry.
        retry: (count, error) =>
          count < 2 && !(error instanceof ApiError && error.status >= 400 && error.status < 500),
      },
    },
  })

const createUserRouter = () =>
  createBrowserRouter([
    {
      element: <AppLayout />,
      hydrateFallbackElement: <p className="p-5 text-ash">Загружаем…</p>,
      children: [
        { index: true, element: <ProjectsPage /> },
        { path: 'projects/:projectId', element: <ProjectPage /> },
        { path: 'projects/:projectId/data', element: <ProjectSectionPage section="data" /> },
        { path: 'projects/:projectId/models', element: <ProjectSectionPage section="models" /> },
        { path: 'projects/:projectId/saved', element: <ProjectSectionPage section="saved" /> },
        { path: 'projects/:projectId/experiments', element: <ExperimentsPage /> },
        { path: 'projects/:projectId/compare', element: <ComparePage /> },
        { path: 'datasets/:datasetId', element: <DatasetPage /> },
        {
          path: 'models/:modelId',
          handle: { isWide: true },
          // The library of the canvas is large, so it is loaded only when needed.
          lazy: async () => ({ Component: (await import('../pages/ModelPage')).ModelPage }),
        },
        { path: 'models/:modelId/training', element: <TrainingPage /> },
        {
          path: 'training/:runId',
          handle: { isWide: true },
          lazy: async () => ({ Component: (await import('../pages/RunPage')).RunPage }),
        },
        {
          path: 'saved/:savedId',
          handle: { isWide: true },
          lazy: async () => ({ Component: (await import('../pages/SavedModelPage')).SavedModelPage }),
        },
        { path: 'profile', element: <ProfilePage /> },
      ],
    },
    { path: '*', element: <Navigate to="/" replace /> },
  ])

const createGuestRouter = () =>
  createBrowserRouter([
    { path: 'register', element: <AuthPage mode="register" /> },
    { path: 'login', element: <AuthPage mode="login" /> },
    { path: '*', element: <Navigate to="/login" replace /> },
  ])

function UserRoutes() {
  // Created on sign-in, so one user's cached data never reaches the next.
  const [queryClient] = useState(createQueryClient)
  const [router] = useState(createUserRouter)
  return (
    <QueryClientProvider client={queryClient}>
      <RouterProvider router={router} />
    </QueryClientProvider>
  )
}

function GuestRoutes() {
  const [router] = useState(createGuestRouter)
  return <RouterProvider router={router} />
}

export function App() {
  const status = useSession((state) => state.status)
  const [error, setError] = useState<unknown>(null)

  const restore = () => {
    setError(null)
    refreshSession().catch((reason: unknown) => {
      // 401 only means that nobody is signed in.
      if (!(reason instanceof ApiError && reason.status === 401)) setError(reason)
    })
  }
  useEffect(restore, [])

  if (status === 'loading') {
    return (
      <main className="space-y-4 p-8">
        {error ? (
          <>
            <ErrorMessage>{describeError(error)}</ErrorMessage>
            <Button onClick={restore}>Повторить</Button>
          </>
        ) : (
          <p className="text-ash">Загружаем…</p>
        )}
      </main>
    )
  }
  return status === 'user' ? <UserRoutes /> : <GuestRoutes />
}
