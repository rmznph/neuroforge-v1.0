import { z } from 'zod'
import {
  comparisonSchema,
  frameSchema,
  reportSchema,
  trainingRunSchema,
  type RunSettings,
} from '../types/training'
import { request, requestVoid } from './api'

export const listRuns = (modelId: string) =>
  request(z.array(trainingRunSchema), `/training-runs?model_id=${encodeURIComponent(modelId)}`)

export const listProjectRuns = (projectId: string) =>
  request(z.array(trainingRunSchema), `/training-runs?project_id=${encodeURIComponent(projectId)}`)

export const compareRuns = (ids: string[]) =>
  request(
    comparisonSchema,
    `/experiments/compare?${new URLSearchParams(ids.map((id) => ['run_id', id]))}`,
  )

export const getReport = (id: string) => request(reportSchema, `/training-runs/${id}/report`)

/** Pictures of the network in some epochs, the first epochs are filmed in detail. */
export const listFrames = (id: string) =>
  request(z.array(frameSchema), `/training-runs/${id}/frames`)

export const updateRun = (id: string, changes: { name: string; note: string }) =>
  request(trainingRunSchema, `/training-runs/${id}`, { method: 'PATCH', body: changes })

/** Repeat with the same network, data and settings. */
export const restartRun = (id: string) =>
  request(trainingRunSchema, `/training-runs/${id}/restart`, { method: 'POST' })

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
