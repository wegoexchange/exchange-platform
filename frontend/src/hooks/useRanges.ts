import { useEffect, useState } from 'react'
import { getDefiRanges, getRanges } from '../api/client'
import type { Currency, DefiProvider, Range, SwapMode } from '../types'

type UseRangesParams = {
  from: Currency | null
  to: Currency | null
  fixed?: boolean
  reverse?: boolean
  mode?: SwapMode
  provider?: DefiProvider
}

export function useRanges({
  from,
  to,
  fixed = false,
  reverse = false,
  mode = 'cefi',
  provider = 'auto',
}: UseRangesParams) {
  const [ranges, setRanges] = useState<Range | null>(null)

  useEffect(() => {
    if (!from || !to) {
      setRanges(null)
      return
    }

    let alive = true

    const load = async () => {
      try {
        const data =
          mode === 'defi'
            ? await getDefiRanges({ from, to, provider })
            : await getRanges({
                from,
                to,
                fixed,
                reverse,
              })

        if (alive) setRanges(data)
      } catch {
        if (alive) setRanges(null)
      }
    }

    load()

    return () => {
      alive = false
    }
  }, [from, to, fixed, reverse, mode, provider])

  return { ranges }
}
