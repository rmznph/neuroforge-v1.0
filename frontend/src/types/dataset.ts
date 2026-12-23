import { z } from 'zod'

const statusSchema = z.enum(['processing', 'ready', 'failed'])

export const datasetSchema = z.object({
  id: z.string(),
  project_id: z.string(),
  name: z.string(),
  created_at: z.string(),
  version: z.object({
    number: z.number(),
    status: statusSchema,
    error: z.string().nullable(),
    filename: z.string(),
    format: z.string(),
    size_bytes: z.number(),
    row_count: z.number().nullable(),
    column_count: z.number().nullable(),
  }),
})

const nullableNumber = z.number().nullable()

const columnSchema = z.object({
  name: z.string(),
  kind: z.enum(['numeric', 'categorical']),
  integer: z.boolean(),
  missing: z.number(),
  unique: z.number(),
  top_values: z.array(z.object({ value: z.union([z.string(), z.number()]), count: z.number() })),
  statistics: z
    .object({
      min: nullableNumber,
      max: nullableNumber,
      mean: nullableNumber,
      median: nullableNumber,
      std: nullableNumber,
      q1: nullableNumber,
      q3: nullableNumber,
      outliers: z.number(),
      histogram: z.object({ counts: z.array(z.number()), edges: z.array(z.number()) }),
    })
    .nullable(),
})

export const contentSchema = z.object({
  profile: z.object({
    rows: z.number(),
    duplicates: z.number(),
    missing: z.number(),
    columns: z.array(columnSchema),
    correlation: z
      .object({ columns: z.array(z.string()), values: z.array(z.array(nullableNumber)) })
      .nullable(),
  }),
  preview: z.object({
    columns: z.array(z.string()),
    rows: z.array(z.array(z.union([z.string(), z.number()]).nullable())),
  }),
})

const numericFeatureSchema = z.object({
  kind: z.literal('numeric'),
  name: z.string(),
  missing: z.enum(['drop_rows', 'mean', 'median', 'most_frequent', 'constant']),
  fill_value: nullableNumber,
  scaling: z.enum(['none', 'minmax', 'standard', 'robust']),
})

const categoricalFeatureSchema = z.object({
  kind: z.literal('categorical'),
  name: z.string(),
  missing: z.enum(['drop_rows', 'most_frequent', 'constant']),
  fill_value: z.string().nullable(),
  encoding: z.enum(['one_hot', 'label']),
})

const featureSchema = z.discriminatedUnion('kind', [numericFeatureSchema, categoricalFeatureSchema])

const configSchema = z.object({
  task: z.enum(['classification', 'regression']),
  target: z.string(),
  features: z.array(featureSchema),
  drop_duplicates: z.boolean(),
  split: z.object({
    train: z.number(),
    validation: z.number(),
    test: z.number(),
    seed: z.number(),
    stratify: z.boolean(),
  }),
})

export const validationSchema = z.object({
  issues: z.array(
    z.object({
      severity: z.enum(['error', 'warning']),
      column: z.string().nullable(),
      message: z.string(),
    }),
  ),
})

const splitReportSchema = z.object({ rows: z.number(), classes: z.array(z.number()).optional() })

export const preparationSchema = z.object({
  id: z.string(),
  status: statusSchema,
  error: z.string().nullable(),
  config: configSchema,
  report: z
    .object({
      rows_total: z.number(),
      rows_removed: z.object({
        missing_target: z.number(),
        duplicates: z.number(),
        missing_features: z.number(),
      }),
      splits: z.object({
        train: splitReportSchema,
        validation: splitReportSchema,
        test: splitReportSchema,
      }),
      classes: z.array(z.string()).nullable(),
      input_features: z.number(),
      output_features: z.number(),
      output_names: z.array(z.string()),
      warnings: z.array(z.string()),
    })
    .nullable(),
  created_at: z.string(),
})

export type Dataset = z.infer<typeof datasetSchema>
export type DatasetContent = z.infer<typeof contentSchema>
export type Profile = DatasetContent['profile']
export type Column = z.infer<typeof columnSchema>
export type NumericFeature = z.infer<typeof numericFeatureSchema>
export type CategoricalFeature = z.infer<typeof categoricalFeatureSchema>
export type Feature = z.infer<typeof featureSchema>
export type PreparationConfig = z.infer<typeof configSchema>
export type Issue = z.infer<typeof validationSchema>['issues'][number]
export type Preparation = z.infer<typeof preparationSchema>
export type PreparationReport = NonNullable<Preparation['report']>
