import { useEffect } from 'react'
import { create } from 'zustand'

export type Section = 'overview' | 'data' | 'models' | 'experiments' | 'saved'
export type Crumb = { label: string; to?: string }

type Place = {
  projectId: string | null
  section: Section | null
  /** The way from the section to the page. */
  crumbs: Crumb[]
}

/** Where the user is. Pages know it only after loading, the navigation needs it all the time. */
export const usePlace = create<Place>(() => ({ projectId: null, section: null, crumbs: [] }))

/** Tell the navigation what page this is. While it is loading, pass null: the old place stays. */
export function useSetPlace(place: Place | null, title?: string) {
  const text = place && JSON.stringify(place)
  useEffect(() => {
    if (text) usePlace.setState(JSON.parse(text) as Place)
  }, [text])
  const name = title ?? place?.crumbs.at(-1)?.label
  useEffect(() => {
    if (name) document.title = `${name} — Neuroforge`
  }, [name])
}
