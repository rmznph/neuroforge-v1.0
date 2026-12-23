import { z } from 'zod'
import {
  analysisSchema,
  modelSchema,
  modelVersionSchema,
  preparedDataSchema,
  versionSummarySchema,
  type Architecture,
  type ModelData,
} from '../types/model'
import { request, requestVoid } from './api'

const byProject = (projectId: string) => `project_id=${encodeURIComponent(projectId)}`

export const listPreparedData = (projectId: string) =>
  request(z.array(preparedDataSchema), `/preparations?${byProject(projectId)}`)

export const listModels = (projectId: string) =>
  request(z.array(modelSchema), `/models?${byProject(projectId)}`)

export const createModel = (body: ModelData & { project_id: string; name: string }) =>
  request(modelSchema, '/models', { method: 'POST', body })

export const getModel = (id: string) => request(modelSchema, `/models/${id}`)

export const deleteModel = (id: string) => requestVoid(`/models/${id}`, { method: 'DELETE' })

export const changeModelData = (id: string, body: ModelData) =>
  request(modelSchema, `/models/${id}/data`, { method: 'PUT', body })

export const validateModel = (id: string, architecture: Architecture) =>
  request(analysisSchema, `/models/${id}/validate`, { method: 'POST', body: { architecture } })

export const listVersions = (id: string) =>
  request(z.array(versionSummarySchema), `/models/${id}/versions`)

export const getVersion = (id: string, number: number) =>
  request(modelVersionSchema, `/models/${id}/versions/${number}`)

export const saveVersion = (id: string, architecture: Architecture) =>
  request(versionSummarySchema, `/models/${id}/versions`, {
    method: 'POST',
    body: { architecture },
  })
