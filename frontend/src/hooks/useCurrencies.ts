import { useEffect, useState } from 'react'
import { getCurrencies, getDefiCurrencies } from '../api/client'
import type { Currency, DefiProvider, SwapMode } from '../types'

type CacheKey = SwapMode | `defi:${DefiProvider}`

const cache: Partial<Record<CacheKey, Currency[] | null>> = {
  cefi: null,
  defi: null,
}

const pending: Partial<Record<CacheKey, Promise<Currency[]> | null>> = {
  cefi: null,
  defi: null,
}

const cacheKey = (mode: SwapMode, provider: DefiProvider) =>
  mode === 'defi' ? (`defi:${provider}` as CacheKey) : mode

const hasCachedCurrencies = (key: CacheKey) =>
  cache[key] !== undefined && cache[key] !== null

async function loadCurrencies(mode: SwapMode, provider: DefiProvider) {
  const key = cacheKey(mode, provider)
  if (hasCachedCurrencies(key)) return cache[key] || []

  pending[key] ||= (async () => {
    try {
      const data = mode === 'defi' ? await getDefiCurrencies(provider) : await getCurrencies()
      cache[key] = Array.isArray(data) ? data : []
      return cache[key] || []
    } finally {
      pending[key] = null
    }
  })()

  return pending[key]
}

export function useCurrencies(mode: SwapMode = 'cefi', provider: DefiProvider = 'auto') {
  const key = cacheKey(mode, provider)
  const [currencies, setCurrencies] = useState<Currency[]>(
    hasCachedCurrencies(key) ? cache[key] || [] : []
  )
  const [loading, setLoading] = useState(!hasCachedCurrencies(key))
  const [error, setError] = useState("")
  const [stateKey, setStateKey] = useState(key)

  useEffect(() => {
    let alive = true
    const nextKey = cacheKey(mode, provider)

    const load = async () => {
      const cachedCurrencies = cache[nextKey]
      const hasCached = hasCachedCurrencies(nextKey)

      setStateKey(nextKey)
      setCurrencies(hasCached ? cachedCurrencies || [] : [])
      setLoading(!hasCached)

      try {
        setError("")
        const data = await loadCurrencies(mode, provider)
        if (!alive) return
        setCurrencies(data)
      } catch (err) {
        if (!alive) return
        setCurrencies([])
        setError(err instanceof Error ? err.message : "Could not load currencies.")
      } finally {
        if (alive) setLoading(false)
      }
    }

    load()

    return () => {
      alive = false
    }
  }, [mode, provider])

  const isCurrentKey = stateKey === key

  return {
    currencies: isCurrentKey ? currencies : [],
    loading: isCurrentKey ? loading : true,
    error: isCurrentKey ? error : "",
  }
}
