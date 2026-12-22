import { useEffect, useState } from 'react'
import { isApiAvailable } from '../services/health'

const LABELS = {
  checking: 'проверка…',
  online: 'доступен',
  offline: 'недоступен',
}

export function App() {
  const [api, setApi] = useState<keyof typeof LABELS>('checking')

  useEffect(() => {
    void isApiAvailable().then((ok) => setApi(ok ? 'online' : 'offline'))
  }, [])

  return (
    <main>
      <h1>NEUROFORGE</h1>
      <p>Backend: {LABELS[api]}</p>
    </main>
  )
}
