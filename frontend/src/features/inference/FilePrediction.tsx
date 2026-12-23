import { useMutation } from '@tanstack/react-query'
import { useRef } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { describeRefusal } from '../../services/api'
import { predictFile } from '../../services/registry'
import type { FilePrediction as Result, SavedModel } from '../../types/registry'
import { saveFile } from '../../utils/download'
import { formatCell, formatNumber, formatPercent, formatRows } from '../../utils/format'
import { METRICS } from '../training/labels'

const ADDED = /^(Ответ сети|Уверенность|Вероятность .*|Почему нет ответа)$/

/** Answers of the network are rounded, values of the user are not. */
function showCell(column: string, value: string | number | null): string {
  if (typeof value !== 'number' || !ADDED.test(column)) return formatCell(value)
  return column === 'Ответ сети' ? formatNumber(value) : formatPercent(value)
}

function ResultTable({ result }: { result: Result }) {
  // The answers come first: a wide table would hide them behind the edge.
  const order = result.columns
    .map((name, index) => ({ name, index, isAdded: ADDED.test(name) }))
    .sort((a, b) => Number(b.isAdded) - Number(a.isAdded))
  return (
    <div>
      {result.rows > result.preview.length && (
        <p className="mb-2 text-sm text-ash">
          Показаны первые {formatRows(result.preview.length)}. В файле будут все.
        </p>
      )}
      <div className="max-h-96 overflow-auto">
        <table className="w-full text-left text-sm whitespace-nowrap tabular-nums">
          <thead className="sticky top-0 bg-graphite">
            <tr>
              {order.map(({ name, isAdded }) => (
                <th key={name} className={`px-3 py-2 font-medium ${isAdded ? '' : 'text-ash'}`}>
                  {name}
                </th>
              ))}
            </tr>
          </thead>
          <tbody className="divide-y divide-seam/40">
            {result.preview.map((row, i) => (
              <tr key={i}>
                {order.map(({ name, index, isAdded }) => (
                  <td key={name} className={`px-3 py-1.5 ${isAdded ? '' : 'text-ash'}`}>
                    {showCell(name, row[index]!)}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  )
}

export function FilePrediction({ model }: { model: SavedModel }) {
  const input = useRef<HTMLInputElement>(null)
  const { features, target } = model.transform
  const predict = useMutation({
    mutationFn: (file: File) => predictFile(model.id, file),
  })
  const result = predict.data
  return (
    <div className="space-y-6">
      <p className="max-w-2xl text-ash">
        Загрузите таблицу до 10 МБ и 100 000 строк с такими же столбцами, как в обучающих данных:{' '}
        {features
          .slice(0, 8)
          .map(({ name }) => name)
          .join(', ')}
        {features.length > 8 && ` и ещё ${features.length - 8}`}. Если в ней есть столбец «
        {target.name}» с правильными ответами, покажем и качество.
      </p>
      <input
        ref={input}
        type="file"
        hidden
        aria-label="Файл с новыми данными"
        accept=".csv,.tsv,.xlsx,.json,.npz"
        onChange={(event) => {
          const file = event.target.files?.[0]
          // Cleared so that the same file can be chosen again.
          event.target.value = ''
          if (file) predict.mutate(file)
        }}
      />
      <div className="flex flex-wrap gap-3">
        <Button onClick={() => input.current?.click()} disabled={predict.isPending}>
          {predict.isPending ? 'Считаем…' : 'Выбрать файл'}
        </Button>
        {result && (
          <Button
            variant="secondary"
            onClick={() =>
              // The mark at the start tells Excel that the text is in UTF-8.
              saveFile(
                new Blob(['\ufeff', result.csv], { type: 'text/csv' }),
                `${predict.variables.name.replace(/\.[^.]*$/, '')} с ответами.csv`,
              )
            }
          >
            Скачать результат
          </Button>
        )}
      </div>
      {predict.isError && (
        <ErrorMessage>
          {describeRefusal(predict.error, {
            413: 'Файл слишком большой. Можно загрузить до 10 МБ.',
          })}
        </ErrorMessage>
      )}
      {result && (
        <>
          <div role="status" className="space-y-2">
            <p>
              Готово, {formatRows(result.rows)}. Расчёт занял{' '}
              {formatNumber(result.inference_time_ms)} мс.
            </p>
            {result.failed > 0 && (
              <p className="text-straw">
                Без ответа осталось: {formatRows(result.failed)}. Причина указана в таблице.
              </p>
            )}
            {result.warnings.map((text) => (
              <p key={text} className="text-straw">
                {text}
              </p>
            ))}
          </div>
          {result.metrics && (
            <dl
              aria-label="Сравнение с правильными ответами"
              className="flex flex-wrap gap-x-10 gap-y-4"
            >
              {METRICS[model.task].flatMap(({ key, name, format }) => {
                const value = result.metrics?.[key]
                return value == null
                  ? []
                  : [
                      <div key={key}>
                        <dt className="text-sm text-ash">{name}</dt>
                        <dd className="text-xl font-semibold tabular-nums">{format(value)}</dd>
                      </div>,
                    ]
              })}
            </dl>
          )}
          <ResultTable result={result} />
        </>
      )}
    </div>
  )
}
