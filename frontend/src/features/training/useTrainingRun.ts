import { useCallback, useEffect, useRef, useState } from 'react'
import { refreshSession } from '../../services/api'
import { trainingSocket } from '../../services/training'
import { useSession } from '../../stores/session'
import {
  trainingUpdateSchema,
  type Epoch,
  type Snapshot,
  type TrainingRun,
  type TrainingUpdate,
} from '../../types/training'

export type Live = { run: TrainingRun; epochs: Epoch[]; network: Snapshot | null }

/** Add new epochs. A resumed run may go back to a checkpoint, then later epochs are replaced. */
export function applyUpdate(live: Live | null, { run, epochs, network }: TrainingUpdate): Live {
  const known = live?.epochs ?? []
  const limit = Math.min(run.epochs_done, (epochs[0]?.epoch ?? Infinity) - 1)
  const isExtension = (known.at(-1)?.epoch ?? 0) <= limit
  if (isExtension && epochs.length === 0) return { run, epochs: known, network }
  return { run, epochs: [...known.filter(({ epoch }) => epoch <= limit), ...epochs], network }
}

const RETRY_MS = 2000

/** Follow a run through a WebSocket. The server closes it when the run ends. */
export function useTrainingRun(runId: string) {
  const [live, setLive] = useState<Live | null>(null)
  const [problem, setProblem] = useState<'offline' | 'not-found' | null>(null)
  const [attempt, setAttempt] = useState(0)
  const lastEpoch = useRef(0)

  useEffect(() => {
    lastEpoch.current = live?.epochs.at(-1)?.epoch ?? 0
  }, [live])

  useEffect(() => {
    let isCurrent = true
    let timer: ReturnType<typeof setTimeout> | undefined
    const retry = () => {
      if (isCurrent) timer = setTimeout(() => setAttempt((value) => value + 1), RETRY_MS)
    }

    const socket = trainingSocket(runId)
    socket.onopen = () => {
      const token = useSession.getState().accessToken ?? ''
      socket.send(JSON.stringify({ token, after: lastEpoch.current }))
    }
    socket.onmessage = ({ data }: MessageEvent<string>) => {
      if (!isCurrent) return
      const update = trainingUpdateSchema.parse(JSON.parse(data))
      setProblem(null)
      setLive((previous) => applyUpdate(previous, update))
    }
    socket.onclose = ({ code }) => {
      if (!isCurrent || code === 1000) return
      if (code === 4404) {
        setProblem('not-found')
      } else if (code === 4401) {
        // The access token has expired.
        refreshSession().then(() => isCurrent && setAttempt((value) => value + 1), retry)
      } else {
        setProblem('offline')
        retry()
      }
    }
    return () => {
      isCurrent = false
      clearTimeout(timer)
      socket.close()
    }
  }, [runId, attempt])

  /** Show the answer to a command at once, and listen again if the run had ended. */
  const setRun = useCallback((run: TrainingRun) => {
    setLive((previous) =>
      applyUpdate(previous, { run, epochs: [], network: previous?.network ?? null }),
    )
    setAttempt((value) => value + 1)
  }, [])

  return { live, problem, setRun }
}
