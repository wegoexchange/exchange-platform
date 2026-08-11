import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { checkExchange, createExchange } from '../api/client'
import type { SwapPayload } from '../types'

export function useSwap() {
  const navigate = useNavigate()
  const [loading, setLoading] = useState(false)

  const create = async (payload: SwapPayload) => {
    try {
      setLoading(true)

      await checkExchange({
        from: payload.from,
        to: payload.to,
        amount: payload.amount,
        fixed: false
      })

      const res = await createExchange({
        tickerFrom: payload.from.ticker,
        providerTickerFrom: payload.from.providerTicker,
        networkFrom: payload.from.network,
        tickerTo: payload.to.ticker,
        providerTickerTo: payload.to.providerTicker,
        networkTo: payload.to.network,
        amount: payload.amount,
        fixed: false,
        reverse: false,
        addressTo: payload.address,
        userRefundAddress: '',
        userRefundExtraId: '',
        rateId: payload.rateId
      })

      navigate(`/swap?id=${res.id}`)
    } finally {
      setLoading(false)
    }
  }

  return { create, loading }
}
