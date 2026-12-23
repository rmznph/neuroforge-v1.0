import { z } from 'zod'
import { architectureSchema } from './model'

const optimizerSchema = z.discriminatedUnion('type', [
  z.object({ type: z.literal('sgd'), learning_rate: z.number(), weight_decay: z.number() }),
  z.object({
    type: z.literal('momentum'),
    learning_rate: z.number(),
    weight_decay: z.number(),
    momentum: z.number(),
  }),
  z.object({
    type: z.literal('adam'),
    learning_rate: z.number(),
    weight_decay: z.number(),
    beta1: z.number(),
    beta2: z.number(),
    epsilon: z.number(),
  }),
])

export const trainingConfigSchema = z.object({
  epochs: z.number(),
  batch_size: z.number(),
  optimizer: optimizerSchema,
  loss: z.enum(['cross_entropy', 'bce_with_logits', 'mse', 'mae']).nullable(),
  seed: z.number(),
  early_stopping: z.number().nullable(),
})

const splitSchema = z.enum(['train', 'validation', 'test'])

export const trainingRunSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  model_id: z.string(),
  number: z.number(),
  version_number: z.number(),
  model_name: z.string(),
  name: z.string(),
  note: z.string(),
  preparation_id: z.string().nullable(),
  data: z.object({
    dataset: z.string(),
    target: z.string(),
    rows: z.object({ train: z.number(), validation: z.number(), test: z.number() }),
  }),
  task: z.enum(['classification', 'regression']),
  engine: z.enum(['numpy', 'pytorch']),
  device: z.enum(['auto', 'cpu', 'cuda']),
  config: trainingConfigSchema,
  status: z.enum(['queued', 'running', 'paused', 'completed', 'stopped', 'failed']),
  command: z.enum(['pause', 'stop']).nullable(),
  error: z.string().nullable(),
  epochs_done: z.number(),
  seconds: z.number(),
  environment: z
    .object({
      python: z.string(),
      numpy: z.string(),
      device: z.object({
        type: z.enum(['cpu', 'cuda']),
        name: z.string(),
        memory_bytes: z.number().nullish(),
        torch_version: z.string().optional(),
      }),
    })
    .nullable(),
  metrics: z
    .partialRecord(splitSchema, z.record(z.string(), z.number().nullable()))
    .nullable(),
  can_resume: z.boolean(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  finished_at: z.string().nullable(),
})

export const epochSchema = z.object({
  epoch: z.number(),
  train_loss: z.number(),
  train_accuracy: z.number().nullable(),
  validation_loss: z.number().nullable(),
  validation_accuracy: z.number().nullable(),
  learning_rate: z.number(),
  seconds: z.number(),
  memory_bytes: z.number().nullable(),
  gradient_norms: z.record(z.string(), z.number()),
})

const layerSnapshotSchema = z.object({
  id: z.string(),
  size: z.number(),
  neurons: z.array(z.number()),
  values: z.array(z.number()).nullish(),
  biases: z.array(z.number()).nullish(),
  weights: z.array(z.array(z.number())).nullish(),
})

/** A picture of a network with real numbers: some neurons of every layer. */
export const snapshotSchema = z.object({ layers: z.array(layerSnapshotSchema) })

/** A picture of the network after some epoch. */
export const frameSchema = snapshotSchema.extend({ epoch: z.number() })

export const trainingUpdateSchema = z.object({
  run: trainingRunSchema,
  epochs: z.array(epochSchema),
  network: snapshotSchema.nullable(),
})

const curveSchema = z.array(z.tuple([z.number(), z.number()])).nullish()

const classificationSchema = z.object({
  rows: z.number(),
  matrix: z.array(z.array(z.number())).nullable(),
  classes: z.array(
    z.object({
      precision: z.number(),
      recall: z.number(),
      f1: z.number(),
      rows: z.number(),
      roc: curveSchema,
      pr: curveSchema,
    }),
  ),
})

const regressionSchema = z.object({
  rows: z.number(),
  points: z.array(z.tuple([z.number(), z.number()])),
  errors: z.object({ counts: z.array(z.number()), edges: z.array(z.number()) }),
})

export const reportSchema = z.object({
  classes: z.array(z.string()).nullable(),
  splits: z.partialRecord(splitSchema, z.union([classificationSchema, regressionSchema])),
})

export const comparisonSchema = z.array(
  z.object({
    run: trainingRunSchema,
    architecture: architectureSchema,
    history: z.array(
      epochSchema.pick({
        epoch: true,
        train_loss: true,
        validation_loss: true,
        train_accuracy: true,
        validation_accuracy: true,
      }),
    ),
  }),
)

export type Split = z.infer<typeof splitSchema>
export type ClassificationReport = z.infer<typeof classificationSchema>
export type RegressionReport = z.infer<typeof regressionSchema>
export type ComparedRun = z.infer<typeof comparisonSchema>[number]
export type TrainingConfig = z.infer<typeof trainingConfigSchema>
export type Optimizer = TrainingConfig['optimizer']
export type TrainingRun = z.infer<typeof trainingRunSchema>
export type Snapshot = z.infer<typeof snapshotSchema>
export type Frame = z.infer<typeof frameSchema>
export type Epoch = z.infer<typeof epochSchema>
export type TrainingUpdate = z.infer<typeof trainingUpdateSchema>
/** What defines a run, together with the model. */
export type RunSettings = Pick<TrainingRun, 'version_number' | 'engine' | 'device' | 'config'>
