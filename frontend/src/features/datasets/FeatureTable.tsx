import { Select } from '../../components/ui/Select'
import type { Column, Feature, Issue } from '../../types/dataset'
import { formatCount } from '../../utils/format'
import { categoricalFeature, defaultFeature, numericFeature } from './config'

const NUMERIC_MISSING = [
  ['median', 'Медиана'],
  ['mean', 'Среднее'],
  ['most_frequent', 'Самое частое'],
  ['constant', 'Своё значение'],
  ['drop_rows', 'Удалить строки'],
] as const
const CATEGORICAL_MISSING = [
  ['most_frequent', 'Самое частое'],
  ['constant', 'Своё значение'],
  ['drop_rows', 'Удалить строки'],
] as const
const SCALING = [
  ['standard', 'Z-score'],
  ['minmax', 'Min-Max'],
  ['robust', 'Robust'],
  ['none', 'Без изменений'],
] as const
const ENCODING = [
  ['one_hot', 'One-Hot'],
  ['label', 'Label'],
] as const
const KINDS = [
  ['numeric', 'Число'],
  ['categorical', 'Категория'],
] as const

type RowProps = {
  column: Column
  feature: Feature | undefined
  issues: Issue[]
  onChange: (feature: Feature | null) => void
}

function FeatureRow({ column, feature, issues, onChange }: RowProps) {
  const { name } = column
  return (
    <tr className="border-t border-seam/60 align-top">
      <td className="px-3 py-3">
        <label className="flex items-start gap-2.5">
          <input
            type="checkbox"
            checked={feature !== undefined}
            onChange={(event) => onChange(event.target.checked ? defaultFeature(column) : null)}
            className="mt-1 accent-straw"
          />
          <span className="max-w-60 min-w-32 wrap-anywhere">{name}</span>
        </label>
        {issues.map(({ message, severity }) => (
          <p
            key={message}
            className={`mt-1 max-w-60 pl-6 ${severity === 'error' ? 'text-alarm' : 'text-straw'}`}
          >
            {message}
          </p>
        ))}
      </td>
      <td className="px-3 py-2">
        {feature && column.kind === 'numeric' ? (
          <Select
            aria-label={`Тип: ${name}`}
            value={feature.kind}
            options={KINDS}
            onChange={(kind) =>
              onChange(kind === 'numeric' ? numericFeature(name) : categoricalFeature(name))
            }
          />
        ) : (
          <span className="block py-1.5 text-ash">
            {column.kind === 'numeric' ? 'Число' : 'Категория'}
          </span>
        )}
      </td>
      <td className="px-3 py-3.5 text-right tabular-nums">{formatCount(column.missing)}</td>
      <td className="px-3 py-2">
        <div className="flex gap-2">
          {feature?.kind === 'numeric' && (
            <Select
              aria-label={`Заполнение пропусков: ${name}`}
              value={feature.missing}
              options={NUMERIC_MISSING}
              onChange={(missing) => onChange({ ...feature, missing })}
            />
          )}
          {feature?.kind === 'categorical' && (
            <Select
              aria-label={`Заполнение пропусков: ${name}`}
              value={feature.missing}
              options={CATEGORICAL_MISSING}
              onChange={(missing) => onChange({ ...feature, missing })}
            />
          )}
          {feature?.missing === 'constant' && (
            <input
              aria-label={`Своё значение: ${name}`}
              type={feature.kind === 'numeric' ? 'number' : 'text'}
              step="any"
              maxLength={200}
              value={feature.fill_value ?? ''}
              onChange={({ target }) =>
                onChange(
                  feature.kind === 'numeric'
                    ? { ...feature, fill_value: target.value === '' ? null : Number(target.value) }
                    : { ...feature, fill_value: target.value || null },
                )
              }
              className="w-24 rounded-md border border-seam bg-plate px-2 py-1.5"
            />
          )}
        </div>
      </td>
      <td className="px-3 py-2">
        {feature?.kind === 'numeric' && (
          <Select
            aria-label={`Преобразование: ${name}`}
            value={feature.scaling}
            options={SCALING}
            onChange={(scaling) => onChange({ ...feature, scaling })}
          />
        )}
        {feature?.kind === 'categorical' && (
          <Select
            aria-label={`Преобразование: ${name}`}
            value={feature.encoding}
            options={ENCODING}
            onChange={(encoding) => onChange({ ...feature, encoding })}
          />
        )}
      </td>
    </tr>
  )
}

type Props = {
  columns: Column[]
  features: Feature[]
  issues: Issue[]
  onChange: (features: Feature[]) => void
}

export function FeatureTable({ columns, features, issues, onChange }: Props) {
  const byName = new Map(features.map((feature) => [feature.name, feature]))

  const change = (name: string, feature: Feature | null) => {
    const next = new Map(byName)
    if (feature) next.set(name, feature)
    else next.delete(name)
    // Keep the order of the file, so that the same choice always gives the same input.
    onChange(columns.flatMap((column) => next.get(column.name) ?? []))
  }

  return (
    <div className="max-h-[32rem] overflow-auto border-y border-seam/60">
      <table className="w-full text-sm">
        <thead className="sticky top-0 bg-graphite text-ash">
          <tr>
            <th className="px-3 py-2 text-left font-medium">Признак</th>
            <th className="px-3 py-2 text-left font-medium">Тип</th>
            <th className="px-3 py-2 text-right font-medium">Пропуски</th>
            <th className="px-3 py-2 text-left font-medium">Чем заполнить</th>
            <th className="px-3 py-2 text-left font-medium">Преобразование</th>
          </tr>
        </thead>
        <tbody>
          {columns.map((column) => (
            <FeatureRow
              key={column.name}
              column={column}
              feature={byName.get(column.name)}
              issues={issues.filter((issue) => issue.column === column.name)}
              onChange={(feature) => change(column.name, feature)}
            />
          ))}
        </tbody>
      </table>
    </div>
  )
}
