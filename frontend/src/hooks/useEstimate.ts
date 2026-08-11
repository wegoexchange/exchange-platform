import { useEffect, useState } from 'react'
import { getDefiQuote, getEstimate } from '../api/client'
import type { CefiProvider, Currency, DefiProvider, Estimate, SwapMode } from '../types'

type UseEstimateParams = {
  from: Currency | null
  to: Currency | null
  amount: string
  fixed: boolean
  reverse: boolean
  mode?: SwapMode
  provider?: DefiProvider
  cefiProvider?: CefiProvider
  quoteParams?: Record<string, unknown>
  onReset?: () => void
  enabled?: boolean
}

const EMPTY_QUOTE_PARAMS: Record<string, unknown> = {}

export function useEstimate({
  from,
  to,
  amount,
  fixed,
  reverse,
  mode = 'cefi',
  provider = 'auto',
  cefiProvider = 'changelly',
  quoteParams = EMPTY_QUOTE_PARAMS,
  onReset,
  enabled = true
}: UseEstimateParams) {
  const [estimate, setEstimate] = useState<Estimate | null>(null)
  const [loading, setLoading] = useState(false)
  const quoteParamsKey = JSON.stringify(quoteParams)

  useEffect(() => {
    const providerMismatch =
      mode === 'defi' &&
      provider !== 'auto' &&
      Boolean(
        (from?.provider && from.provider !== provider) ||
          (to?.provider && to.provider !== provider) ||
          !from?.mode ||
          !to?.mode
      )

    if (!enabled || !from || !to || !amount || providerMismatch) {
      setEstimate(null)
      setLoading(false)
      return
    }

    let alive = true
    setEstimate(null)
    onReset?.()

    const timeout = setTimeout(async () => {
      try {
        setLoading(true)

        const data =
          mode === 'defi'
            ? await getDefiQuote({ from, to, amount, provider, ...quoteParams })
            : await getEstimate({
                from,
                to,
                amount,
                fixed: fixed,
                reverse: reverse,
                provider: cefiProvider
              })

        if (!alive) return
        setEstimate(data)
      } catch (err) {
        if (!alive) return
        setEstimate({
          unavailable: true,
          message: err instanceof Error ? err.message : "Could not get an exchange quote.",
          estimatedAmount: "",
          fromUsd: "0.00",
          toUsd: "0.00",
        })
      } finally {
        if (alive) setLoading(false)
      }
    }, 600)

    return () => {
      alive = false
      clearTimeout(timeout)
    }
  }, [from, to, amount, fixed, reverse, mode, provider, cefiProvider, quoteParamsKey, onReset, enabled])

  return { estimate, loading }
}
