import { useMutation, useQueryClient } from '@tanstack/react-query'
import { useState } from 'react'
import { Button } from '../../components/ui/Button'
import { ErrorMessage } from '../../components/ui/ErrorMessage'
import { Field } from '../../components/ui/Field'
import { describeError } from '../../services/api'
import { updateRun } from '../../services/training'
import type { TrainingRun } from '../../types/training'

type Props = { run: TrainingRun; onSaved: (run: TrainingRun) => void }

export function RunNotes({ run, onSaved }: Props) {
  const queryClient = useQueryClient()
  const [name, setName] = useState(run.name)
  const [note, setNote] = useState(run.note)
  const save = useMutation({
    mutationFn: () => updateRun(run.id, { name, note }),
    onSuccess: (saved) => {
      setName(saved.name)
      setNote(saved.note)
      void queryClient.invalidateQueries({ queryKey: ['runs'] })
      onSaved(saved)
    },
  })
  const isChanged = name.trim() !== run.name || note.trim() !== run.note

  return (
    <section>
      <h2 className="mb-4 text-xl font-semibold">Заметки</h2>
      <form
        className="max-w-xl space-y-4"
        onSubmit={(event) => {
          event.preventDefault()
          save.mutate()
        }}
      >
        <Field
          label="Название"
          placeholder={`Запуск ${run.number}`}
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <Field
          multiline
          label="Что вы проверяли и что получилось"
          maxLength={5000}
          value={note}
          onChange={(event) => setNote(event.target.value)}
        />
        {save.isError && <ErrorMessage>{describeError(save.error)}</ErrorMessage>}
        <Button type="submit" variant="secondary" disabled={!isChanged || save.isPending}>
          {isChanged ? 'Сохранить заметки' : 'Сохранено'}
        </Button>
      </form>
    </section>
  )
}
