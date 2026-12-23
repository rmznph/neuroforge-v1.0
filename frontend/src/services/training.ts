import { z } from 'zod'
import { trainingRunSchema, type RunSettings } from '../types/training'
import { request, requestVoid } from './api'

export const listRuns = (modelId: string) =>
  request(z.array(trainingRunSchema), `/training-runs?model_id=${encodeURIComponent(modelId)}`)

export const createRun = (modelId: string, settings: RunSettings) =>
  request(trainingRunSchema, '/training-runs', {
    method: 'POST',
    body: { model_id: modelId, ...settings },
  })

export const controlRun = (id: string, action: 'pause' | 'resume' | 'stop') =>
  request(trainingRunSchema, `/training-runs/${id}/${action}`, { method: 'POST' })

export const deleteRun = (id: string) => requestVoid(`/training-runs/${id}`, { method: 'DELETE' })

export function trainingSocket(runId: string): WebSocket {
  const { protocol, host } = window.location
  const scheme = protocol === 'https:' ? 'wss' : 'ws'
  return new WebSocket(`${scheme}://${host}/api/v1/ws/training/${runId}`)
}
