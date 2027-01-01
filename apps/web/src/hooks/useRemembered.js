import { useEffect, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { recall, remember } from '../lib/pageMemory'

/** `useState` that comes back as it was left on Back, Forward and a refresh. `name` must be unique on the page. */
export function useRemembered(name, initial) {
  const { key } = useLocation()
  const [value, setValue] = useState(() => recall(key, name) ?? initial)
  useEffect(() => remember(key, name, value), [key, name, value])
  return [value, setValue]
}
