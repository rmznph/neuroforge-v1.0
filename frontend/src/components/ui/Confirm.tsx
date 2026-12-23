import { create } from 'zustand'
import { Button } from './Button'
import { Dialog } from './Dialog'

type Question = { title: string; text?: string; action: string; isSafe?: boolean }
type Pending = Question & { answer: (isAgreed: boolean) => void }

const useQuestion = create<{ pending: Pending | null }>(() => ({ pending: null }))

/** Ask before something that cannot be undone. */
export const confirm = (question: Question) =>
  new Promise<boolean>((resolve) => {
    useQuestion.getState().pending?.answer(false)
    useQuestion.setState({
      pending: {
        ...question,
        answer: (isAgreed) => {
          useQuestion.setState({ pending: null })
          resolve(isAgreed)
        },
      },
    })
  })

export function ConfirmHost() {
  const pending = useQuestion((state) => state.pending)
  if (!pending) return null
  const { title, text, action, isSafe, answer } = pending
  return (
    <Dialog
      label={title}
      onClose={() => answer(false)}
      className="pop m-auto w-[min(26rem,calc(100vw-2rem))] rounded-2xl p-6"
    >
      <h2 className="text-lg font-semibold wrap-anywhere">{title}</h2>
      {text && <p className="mt-2 text-ash wrap-anywhere">{text}</p>}
      <div className="mt-6 flex flex-wrap justify-end gap-3">
        <Button variant="quiet" autoFocus onClick={() => answer(false)}>
          Отмена
        </Button>
        <Button variant={isSafe ? 'primary' : 'danger'} onClick={() => answer(true)}>
          {action}
        </Button>
      </div>
    </Dialog>
  )
}
