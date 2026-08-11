export interface Currency {
  ticker: string
  network: string
  providerTicker?: string
  name: string
  image: string
  enabled: boolean
  isFiat: boolean
  isAvailableFixed: boolean
  isAvailableFloat: boolean
  mode?: 'cefi' | 'defi'
  chainId?: string | number
  contractAddress?: string
  decimals?: number
  provider?: string
  raw?: Record<string, unknown>
}

export type ApiPayload = Record<string, unknown>
export type SwapMode = 'cefi' | 'defi'
export type CefiProvider = 'changelly' | 'kucoin'
export type DefiProvider = 'auto' | 'changellydefi' | 'omnibridge' | 'bridgers' | 'sushi' | 'sideshift' | 'gmx' | 'xswap'

export interface EstimateRequest {
  from: Currency
  to: Currency
  amount: string
  fixed: boolean
  reverse: boolean
  provider?: DefiProvider | CefiProvider
}

export interface Estimate {
  estimatedAmount?: string
  rateId?: string
  provider?: DefiProvider | string
  routedProvider?: DefiProvider | string
  fees?: unknown
  fromUsd?: string | number
  toUsd?: string | number
  min?: string | number
  max?: string | number
  unavailable?: boolean
  blockPair?: boolean
  message?: string
  raw?: Record<string, unknown>
}

export interface Range {
  min?: string | number
  max?: string | number
}

export interface RangeRequest {
  from: Currency
  to: Currency
  fixed?: boolean
  reverse?: boolean
  provider?: DefiProvider
}

export interface SwapPayload {
  from: Currency
  to: Currency
  amount: string
  address: string
  rateId?: string
}

export interface Exchange {
  id: string
  status: string
  provider?: DefiProvider | string
  routeAdapter?: string
  sourceWallet?: {
    address?: string
    walletId?: string
    walletName?: string
    walletIcon?: string
    chainFamily?: 'evm' | 'solana' | 'tron' | 'bitcoin'
  }
  amount?: number
  expectedAmount?: number
  amountFrom?: string
  amountTo?: string
  tickerFrom?: string
  providerTickerFrom?: string
  networkFrom?: string
  tickerTo?: string
  providerTickerTo?: string
  networkTo?: string
  addressFrom?: string
  addressTo?: string
  hashIn?: string
  hashOut?: string
  refundAddress?: string
  refundHash?: string
  refundAt?: string
  createdAt?: string
  completedAt?: string
  validUntil?: string
  averageShiftSeconds?: string | number
  estimatedSeconds?: string | number
  estimatedTime?: string
  intentId?: string
  type?: 'cefi' | 'defi'
  approvalType?: string
  approvalAccepted?: boolean
  accepted?: boolean
  paramsToSign?: unknown
  quote?: unknown
  fees?: unknown
  txData?: unknown
  approvalHash?: string
  deadlineAt?: string | number
  statusMessage?: string
  stale?: boolean
  raw?: unknown
}
