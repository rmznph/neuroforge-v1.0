import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { useNavigate } from 'react-router'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { describeRefusal } from '../../services/api'
import { saveModel } from '../../services/registry'
import type { TrainingRun } from '../../types/training'

type Props = { run: TrainingRun; onCancel: () => void }

export function SaveModel({ run, onCancel }: Props) {
  const navigate = useNavigate()
  const queryClient = useQueryClient()
  const [name, setName] = useState(run.model_name)
  const [description, setDescription] = useState('')
  const save = useMutation({
    mutationFn: () => saveModel(run.id, { name, description }),
    onSuccess: async (saved) => {
      await queryClient.invalidateQueries({ queryKey: ['saved-models'] })
      await navigate(`/saved/${saved.id}`)
    },
  })
  return (
    <form
      aria-label="Сохранение модели"
      className="space-y-4"
      onSubmit={(event) => {
        event.preventDefault()
        save.mutate()
      }}
    >
      <h2 className="text-lg font-semibold">Сохранение модели</h2>
      <p className="text-ash">Сохранённой модели можно задавать вопросы и скачать её.</p>
      <Field
        label="Название"
        hint="Если такое название уже есть, сохранится следующая версия."
        autoFocus
        required
        maxLength={100}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        multiline
        label="Описание, если нужно"
        maxLength={2000}
        value={description}
        onChange={(event) => setDescription(event.target.value)}
      />
      {save.isError && <ErrorMessage>{describeRefusal(save.error)}</ErrorMessage>}
      <div className="flex gap-3">
        <Button type="submit" disabled={!name.trim() || save.isPending}>
          Сохранить
        </Button>
        <Button variant="secondary" onClick={onCancel}>
          Отмена
        </Button>
      </div>
    </form>
  )
}
