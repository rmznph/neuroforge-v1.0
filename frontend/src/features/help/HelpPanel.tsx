import { Footprints, X } from 'lucide-react'
import { useId, useState } from 'react'
import { useLocation } from 'react-router'
import { GLOSSARY, type TermId } from '../../components/help/glossary'
import { Button } from '../../components/ui/Button'
import { Dialog } from '../../components/ui/Dialog'
import { usePlace } from '../../stores/place'
import { GUIDES, guideFor, startTour, useHelp } from './help'

const TERMS = Object.keys(GLOSSARY) as TermId[]
const close = () => useHelp.setState({ isOpen: false })

/** Advice for the open page and a dictionary. */
export function HelpPanel() {
  const isOpen = useHelp((state) => state.isOpen)
  return isOpen && <Panel />
}

function Panel() {
  const id = useId()
  const { pathname } = useLocation()
  const section = usePlace((state) => state.section)
  const { title, tips, terms, tour } = GUIDES[guideFor(pathname, section)]
  const [query, setQuery] = useState('')
  const wanted = query.trim().toLowerCase()
  const found = wanted
    ? TERMS.filter((term) =>
        `${GLOSSARY[term].name} ${GLOSSARY[term].text}`.toLowerCase().includes(wanted),
      )
    : terms
  return (
    <Dialog
      label="Подсказки"
      onClose={close}
      className="sheet my-0 mr-0 ml-auto h-dvh max-h-none w-[min(27rem,100vw)] max-w-none overflow-y-auto border-y-0 border-r-0 p-6"
    >
      <div className="flex items-start justify-between gap-4">
        <h2 className="text-xl font-semibold">{title}</h2>
        <Button variant="quiet" size="icon" aria-label="Закрыть подсказки" onClick={close}>
          <X size={20} aria-hidden />
        </Button>
      </div>
      <ul className="mt-4 list-disc space-y-3 pl-5 marker:text-teal">
        {tips.map((tip) => (
          <li key={tip}>{tip}</li>
        ))}
      </ul>
      {tour && (
        <Button variant="secondary" className="mt-5" onClick={() => startTour(tour)}>
          <Footprints size={18} aria-hidden /> Показать на экране
        </Button>
      )}

      <h2 className="mt-10 text-lg font-semibold">Словарь</h2>
      <label htmlFor={id} className="sr-only">
        Найти слово
      </label>
      <input
        id={id}
        type="search"
        value={query}
        placeholder="Найти слово, например батч"
        onChange={(event) => setQuery(event.target.value)}
        className="mt-3 w-full rounded-lg border border-seam bg-ink/60 px-3 py-2 placeholder:text-ash/70"
      />
      <dl className="mt-4 space-y-4">
        {found.map((term) => (
          <div key={term}>
            <dt className="font-medium">{GLOSSARY[term].name}</dt>
            <dd className="mt-0.5 text-sm text-ash">{GLOSSARY[term].text}</dd>
          </div>
        ))}
      </dl>
      {found.length === 0 && (
        <p className="mt-4 text-ash">Такого слова в словаре нет. Попробуйте написать короче.</p>
      )}
      {!wanted && (
        <p className="mt-6 text-sm text-ash">
          Здесь слова этой страницы. Поиск идёт по всему словарю.
        </p>
      )}
    </Dialog>
  )
}
