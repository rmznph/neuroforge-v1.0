import { z } from 'zod'
import {
  dashboardSchema,
  filePredictionSchema,
  predictionResponseSchema,
  savedModelSchema,
  savedModelSummarySchema,
  type ExportFormat,
  type Row,
} from '../types/registry'
import { request, requestBlob, requestVoid } from './api'

type Details = { name: string; description: string }

export const listSavedModels = (projectId: string) =>
  request(
    z.array(savedModelSummarySchema),
    `/registry/models?project_id=${encodeURIComponent(projectId)}`,
  )

export const getSavedModel = (id: string) => request(savedModelSchema, `/registry/models/${id}`)

export const saveModel = (runId: string, details: Details) =>
  request(savedModelSchema, '/registry/models', {
    method: 'POST',
    body: { run_id: runId, ...details },
  })

export const updateSavedModel = (id: string, details: Details) =>
  request(savedModelSchema, `/registry/models/${id}`, { method: 'PATCH', body: details })

export const deleteSavedModel = (id: string) =>
  requestVoid(`/registry/models/${id}`, { method: 'DELETE' })

export const exportModel = (id: string, format: ExportFormat) =>
  requestBlob(`/registry/models/${id}/export?format=${format}`)

/** An answer together with the signal that went through the network. */
export const predictRow = (id: string, row: Row) =>
  request(predictionResponseSchema, `/inference/${id}`, {
    method: 'POST',
    body: { rows: [row], trace: true },
  })

export function predictFile(id: string, file: File) {
  const body = new FormData()
  body.set('file', file)
  return request(filePredictionSchema, `/inference/${id}/file`, { method: 'POST', body })
}

export const getDashboard = () => request(dashboardSchema, '/dashboard')
