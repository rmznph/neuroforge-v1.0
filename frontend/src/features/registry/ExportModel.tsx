import { useMutation } from '@tanstack/react-query'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { describeError } from '../../services/api'
import { exportModel } from '../../services/registry'
import type { ExportFormat, SavedModel } from '../../types/registry'
import { saveFile } from '../../utils/download'

const FORMATS: Record<ExportFormat, [title: string, description: string]> = {
  zip: ['Полный пакет', 'Веса, настройки и готовая программа на Python, которая делает предсказания.'],
  onnx: ['ONNX', 'Сеть для других программ и языков. Данные для неё нужно подготовить самостоятельно.'],
  pth: ['Веса PyTorch', 'Файл .pth для своей программы на PyTorch.'],
  npz: ['Веса NumPy', 'Файл .npz с массивами чисел.'],
  json: ['Архитектура', 'Описание слоёв и связей в JSON, без весов.'],
}

export function ExportModel({ model }: { model: SavedModel }) {
  const download = useMutation({
    mutationFn: async (format: ExportFormat) =>
      saveFile(await exportModel(model.id, format), `${model.name} v${model.version}.${format}`),
  })
  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Экспорт</h2>
      <ul className="max-w-3xl divide-y divide-seam/60 border-y border-seam/60">
        {model.formats.map((format) => {
          const [title, description] = FORMATS[format]
          return (
            <li key={format} className="flex items-center justify-between gap-6 px-2 py-3">
              <span className="min-w-0">
                <span className="block font-medium">{title}</span>
                <span className="block text-sm text-ash">{description}</span>
              </span>
              <Button
                variant="secondary"
                aria-label={`Скачать: ${title}`}
                disabled={download.isPending}
                onClick={() => download.mutate(format)}
              >
                Скачать
              </Button>
            </li>
          )
        })}
      </ul>
      {download.isError && (
        <div className="mt-4">
          <ErrorMessage>{describeError(download.error)}</ErrorMessage>
        </div>
      )}
    </section>
  )
}
