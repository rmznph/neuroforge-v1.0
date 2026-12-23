import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { BrowserRouter, Navigate, Route, Routes } from 'react-router'
import { AppLayout } from '../components/AppLayout'
import { Button } from '../components/ui/Button'
import { ErrorMessage } from '../components/ui/ErrorMessage'
import { AuthPage } from '../pages/AuthPage'
import { DatasetPage } from '../pages/DatasetPage'
import { ProfilePage } from '../pages/ProfilePage'
import { ProjectPage } from '../pages/ProjectPage'
import { ProjectsPage } from '../pages/ProjectsPage'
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

function UserRoutes() {
  // Created on sign-in, so one user's cached data never reaches the next.
  const [queryClient] = useState(createQueryClient)
  return (
    <QueryClientProvider client={queryClient}>
      <Routes>
        <Route element={<AppLayout />}>
          <Route index element={<ProjectsPage />} />
          <Route path="projects/:projectId" element={<ProjectPage />} />
          <Route path="datasets/:datasetId" element={<DatasetPage />} />
          <Route path="profile" element={<ProfilePage />} />
        </Route>
        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
    </QueryClientProvider>
  )
}

function GuestRoutes() {
  return (
    <Routes>
      <Route path="register" element={<AuthPage mode="register" />} />
      <Route path="login" element={<AuthPage mode="login" />} />
      <Route path="*" element={<Navigate to="/login" replace />} />
    </Routes>
  )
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
  return <BrowserRouter>{status === 'user' ? <UserRoutes /> : <GuestRoutes />}</BrowserRouter>
}
