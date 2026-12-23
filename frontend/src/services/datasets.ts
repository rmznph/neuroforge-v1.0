import { z } from 'zod'
import {
  contentSchema,
  datasetSchema,
  preparationSchema,
  validationSchema,
  type PreparationConfig,
} from '../types/dataset'
import { request, requestVoid } from './api'

export const listDatasets = (projectId: string) =>
  request(z.array(datasetSchema), `/datasets?project_id=${encodeURIComponent(projectId)}`)

export const getDataset = (id: string) => request(datasetSchema, `/datasets/${id}`)

export const getDatasetContent = (id: string) => request(contentSchema, `/datasets/${id}/preview`)

export function uploadDataset(projectId: string, file: File) {
  const body = new FormData()
  body.set('project_id', projectId)
  body.set('file', file)
  return request(datasetSchema, '/datasets', { method: 'POST', body })
}

export const deleteDataset = (id: string) => requestVoid(`/datasets/${id}`, { method: 'DELETE' })

export const validatePreparation = (id: string, body: PreparationConfig) =>
  request(validationSchema, `/datasets/${id}/validate`, { method: 'POST', body })

export const listPreparations = (id: string) =>
  request(z.array(preparationSchema), `/datasets/${id}/preparations`)

export const createPreparation = (id: string, body: PreparationConfig) =>
  request(preparationSchema, `/datasets/${id}/preparations`, { method: 'POST', body })
