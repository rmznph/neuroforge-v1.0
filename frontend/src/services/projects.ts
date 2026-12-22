import { z } from 'zod'
import { projectSchema } from '../types/api'
import { request, requestVoid } from './api'

export type ProjectInput = { name: string; description: string }

export const listProjects = () => request(z.array(projectSchema), '/projects')

export const getProject = (id: string) => request(projectSchema, `/projects/${id}`)

export const createProject = (body: ProjectInput) =>
  request(projectSchema, '/projects', { method: 'POST', body })

export const updateProject = (id: string, body: ProjectInput) =>
  request(projectSchema, `/projects/${id}`, { method: 'PATCH', body })

export const deleteProject = (id: string) => requestVoid(`/projects/${id}`, { method: 'DELETE' })
