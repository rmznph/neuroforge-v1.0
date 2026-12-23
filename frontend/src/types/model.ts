import { z } from 'zod'

const taskSchema = z.enum(['classification', 'regression'])

export const modelSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  name: z.string(),
  task: taskSchema,
  preparation_id: z.string().nullable(),
  created_at: z.string(),
  updated_at: z.string(),
})

export const preparedDataSchema = z.object({
  id: z.string(),
  dataset_name: z.string(),
  target: z.string(),
  task: taskSchema,
  features: z.number(),
  classes: z.number().nullable(),
  created_at: z.string(),
})

const place = { id: z.string(), position: z.object({ x: z.number(), y: z.number() }) }

const nodeSchema = z.discriminatedUnion('type', [
  z.object({ ...place, type: z.literal('input'), features: z.number() }),
  z.object({ ...place, type: z.literal('dense'), units: z.number() }),
  z.object({ ...place, type: z.literal('dropout'), rate: z.number() }),
  z.object({
    ...place,
    type: z.literal('batch_norm'),
    momentum: z.number(),
    epsilon: z.number(),
  }),
  z.object({ ...place, type: z.literal('leaky_relu'), slope: z.number() }),
  z.object({
    ...place,
    type: z.enum(['flatten', 'relu', 'sigmoid', 'tanh', 'gelu', 'softmax']),
  }),
  z.object({ ...place, type: z.literal('output'), units: z.number() }),
])

export const architectureSchema = z.object({
  nodes: z.array(nodeSchema),
  edges: z.array(z.object({ source: z.string(), target: z.string() })),
})

export const versionSummarySchema = z.object({ number: z.number(), created_at: z.string() })
export const modelVersionSchema = versionSummarySchema.extend({ architecture: architectureSchema })

export const analysisSchema = z.object({
  nodes: z.record(
    z.string(),
    z.object({
      input_size: z.number().nullable(),
      output_size: z.number().nullable(),
      weights: z.number(),
      biases: z.number(),
      parameters: z.number(),
    }),
  ),
  parameters: z.number(),
  issues: z.array(
    z.object({
      severity: z.enum(['error', 'warning']),
      node_id: z.string().nullable(),
      message: z.string(),
    }),
  ),
})

export type Task = z.infer<typeof taskSchema>
export type Model = z.infer<typeof modelSchema>
export type PreparedData = z.infer<typeof preparedDataSchema>
export type Architecture = z.infer<typeof architectureSchema>
export type ArchitectureNode = Architecture['nodes'][number]
export type ModelVersion = z.infer<typeof modelVersionSchema>
export type Analysis = z.infer<typeof analysisSchema>
/** Prepared data, which defines the task, or the task alone. */
export type ModelData = { preparation_id: string } | { task: Task }
