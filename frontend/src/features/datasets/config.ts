import type {
  CategoricalFeature,
  Column,
  Feature,
  NumericFeature,
  PreparationConfig,
  Profile,
} from '../../types/dataset'

const MAX_CLASSES_BY_DEFAULT = 20
const MAX_CATEGORIES_BY_DEFAULT = 100

export const numericFeature = (name: string): NumericFeature => ({
  kind: 'numeric',
  name,
  missing: 'median',
  fill_value: null,
  scaling: 'standard',
})

export const categoricalFeature = (name: string): CategoricalFeature => ({
  kind: 'categorical',
  name,
  missing: 'most_frequent',
  fill_value: null,
  encoding: 'one_hot',
})

export const defaultFeature = (column: Column): Feature =>
  column.kind === 'numeric' ? numericFeature(column.name) : categoricalFeature(column.name)

/** Constant columns teach nothing, and texts with many values are names or identifiers. */
const isUseful = (column: Column) =>
  column.unique > 1 && (column.kind === 'numeric' || column.unique <= MAX_CATEGORIES_BY_DEFAULT)

export function guessTask(column: Column | undefined): PreparationConfig['task'] {
  const isClass =
    column?.kind === 'categorical' || (column?.integer && column.unique <= MAX_CLASSES_BY_DEFAULT)
  return isClass ? 'classification' : 'regression'
}

/** The last column is the usual place for the target. */
export function defaultConfig({ columns }: Profile): PreparationConfig {
  const target = columns.at(-1)
  return {
    task: guessTask(target),
    target: target?.name ?? '',
    features: columns.filter((column) => column !== target && isUseful(column)).map(defaultFeature),
    drop_duplicates: false,
    split: { train: 70, validation: 15, test: 15, seed: 42, stratify: true },
  }
}
