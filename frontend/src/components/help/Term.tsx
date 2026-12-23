import { CircleQuestionMark } from 'lucide-react'
import { GLOSSARY, type TermId } from './glossary'
import { useTip } from './useTip'

/** A question mark that explains a word. */
export function Term({ id }: { id: TermId }) {
  const { name, text } = GLOSSARY[id]
  const { trigger, toggle, tip, isOpen } = useTip(text)
  return (
    <>
      <button
        type="button"
        {...trigger}
        onClick={toggle}
        aria-expanded={isOpen}
        aria-label={`Что такое «${name}»`}
        className="relative inline-grid size-4 shrink-0 place-items-center rounded-full align-[-0.15em] text-ash after:absolute after:-inset-2 hover:text-chalk"
      >
        <CircleQuestionMark size={15} aria-hidden />
      </button>
      {tip}
    </>
  )
}
