import { z } from 'zod'
import { architectureSchema } from './model'
import { snapshotSchema, trainingRunSchema } from './training'

const run = trainingRunSchema.shape

export const savedModelSummarySchema = z.object({
  id: z.string(),
  project_id: z.string(),
  run_id: z.string().nullable(),
  name: z.string(),
  version: z.number(),
  description: z.string(),
  task: run.task,
  engine: run.engine,
  metrics: run.metrics.unwrap(),
  created_at: z.string(),
})

const featureSchema = z.discriminatedUnion('kind', [
  z.object({
    kind: z.literal('numeric'),
    name: z.string(),
    fill: z.number().nullable(),
    // Older models do not know the range of their data.
    low: z.number().optional(),
    high: z.number().optional(),
    outputs: z.array(z.string()),
  }),
  z.object({
    kind: z.literal('categorical'),
    name: z.string(),
    fill: z.string().nullable(),
    categories: z.array(z.string()),
    outputs: z.array(z.string()),
  }),
])

const formatSchema = z.enum(['zip', 'onnx', 'npz', 'pth', 'json'])

export const savedModelSchema = savedModelSummarySchema.extend({
  architecture: architectureSchema,
  transform: z.object({
    features: z.array(featureSchema),
    target: z.object({ name: z.string(), classes: z.array(z.string()).nullable() }),
  }),
  training: trainingRunSchema.pick({
    version_number: true,
    data: true,
    config: true,
    environment: true,
    epochs_done: true,
    seconds: true,
  }),
  formats: z.array(formatSchema),
})

const predictionSchema = z.object({
  class: z.string().optional(),
  confidence: z.number().optional(),
  probabilities: z.record(z.string(), z.number()).optional(),
  value: z.number().optional(),
  error: z.string().optional(),
})

export const predictionResponseSchema = z.object({
  predictions: z.array(predictionSchema),
  warnings: z.array(z.string()),
  inference_time_ms: z.number(),
  network: snapshotSchema.optional(),
})

export const filePredictionSchema = z.object({
  rows: z.number(),
  failed: z.number(),
  warnings: z.array(z.string()),
  metrics: z.record(z.string(), z.number().nullable()).nullable(),
  columns: z.array(z.string()),
  preview: z.array(z.array(z.union([z.string(), z.number()]).nullable())),
  csv: z.string(),
  inference_time_ms: z.number(),
})

export const dashboardSchema = z.object({
  projects: z.number(),
  datasets: z.number(),
  runs: z.number(),
  saved_models: z.number(),
  epochs: z.number(),
  seconds: z.number(),
  latest: z.array(trainingRunSchema),
  failed: z.array(trainingRunSchema),
})

export type SavedModelSummary = z.infer<typeof savedModelSummarySchema>
export type SavedModel = z.infer<typeof savedModelSchema>
export type ModelFeature = z.infer<typeof featureSchema>
export type ExportFormat = z.infer<typeof formatSchema>
export type Row = Record<string, string | number | null>
export type Prediction = z.infer<typeof predictionSchema>
export type FilePrediction = z.infer<typeof filePredictionSchema>
