import { useQuery } from '@tanstack/react-query'
import { useEffect, useState } from 'react'
import { listFrames } from '../../services/training'
import type { Frame, TrainingRun } from '../../types/training'
import { isActive } from './labels'

const FRAME_MS = 180

/** Watching a training again. The last position is always the network as it is now. */
export function useReplay(run: TrainingRun) {
  const isOver = !isActive(run)
  const { data: frames = [] } = useQuery({
    queryKey: ['training-frames', run.id, run.epochs_done],
    queryFn: () => listFrames(run.id),
    enabled: isOver && run.epochs_done > 1,
    staleTime: Infinity,
  })
  const last = frames.at(-1)?.epoch === run.epochs_done ? frames.length - 1 : frames.length
  const [index, setIndex] = useState<number | null>(null)
  const [isPlaying, setIsPlaying] = useState(false)
  const position = isOver ? Math.min(index ?? last, last) : last
  const isMoving = isPlaying && position < last

  useEffect(() => {
    if (!isMoving) return
    const timer = setInterval(() => setIndex((value) => (value ?? last) + 1), FRAME_MS)
    return () => clearInterval(timer)
  }, [isMoving, last])

  const frame: Frame | undefined = position < last ? frames[position] : undefined
  return {
    frame,
    last,
    position,
    isMoving,
    choose: (next: number) => {
      setIsPlaying(false)
      setIndex(next)
    },
    toggle: () => {
      if (!isMoving && position === last) setIndex(0)
      setIsPlaying(!isMoving)
    },
  }
}

export type Replay = ReturnType<typeof useReplay>
