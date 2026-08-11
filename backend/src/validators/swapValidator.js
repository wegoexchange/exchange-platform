const { z } = require("zod");

const amountSchema = z.union([z.string(), z.number()]).refine(
  (value) => {
    const number = Number(value);
    return Number.isFinite(number) && number > 0;
  },
  { message: "Amount must be a positive number" }
);

const decimalsSchema = z.preprocess(
  (value) => (value === "" || value === null ? undefined : value),
  z.coerce.number().int().nonnegative().optional()
);

const currencySchema = z.object({
  ticker: z.string().min(1),
  network: z.string().min(1),
  providerTicker: z.string().optional(),
  name: z.string().optional(),
  image: z.string().optional(),
  enabled: z.boolean().optional(),
  isFiat: z.boolean().optional(),
  isAvailableFixed: z.boolean().optional(),
  isAvailableFloat: z.boolean().optional(),
  mode: z.enum(["cefi", "defi"]).optional(),
  chainId: z.union([z.string(), z.number()]).optional(),
  contractAddress: z.string().optional(),
  decimals: decimalsSchema,
  provider: z.string().optional(),
  raw: z.record(z.string(), z.unknown()).optional(),
}).passthrough();

const providerAliases = {
  automatic: "auto",
  best: "auto",
  bestpartnerroute: "auto",
  router: "auto",
  changelly: "changellydefi",
  changelly_defi: "changellydefi",
  changellydefi: "changellydefi",
  omni: "omnibridge",
  omni_bridge: "omnibridge",
  omnibridge: "omnibridge",
  bridge: "bridgers",
  bridger: "bridgers",
  bridgers: "bridgers",
  sushiswap: "sushi",
  sushi_swap: "sushi",
  sushi: "sushi",
  sideshift: "sideshift",
  sideshiftai: "sideshift",
  side_shift: "sideshift",
  side_shift_ai: "sideshift",
  gmx: "gmx",
  gmxio: "gmx",
  gmx_io: "gmx",
  xspswap: "xswap",
  xswapv2: "xswap",
  xswap_v2: "xswap",
};
const providerValues = new Set(["auto", "changellydefi", "omnibridge", "bridgers", "sushi", "sideshift", "gmx", "xswap"]);
const normalizeProviderToken = (value) =>
  String(value || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

const normalizeProviderValue = (value) => {
  if (value === undefined || value === null || value === "") return "auto";

  const candidates = Array.isArray(value) ? value : [value];
  let fallback = "";

  for (const candidate of candidates) {
    const normalized = normalizeProviderToken(candidate);
    const canonical = providerAliases[normalized] || normalized;

    if (!fallback && canonical) fallback = canonical;
    if (providerValues.has(canonical)) return canonical;
  }

  return fallback || "auto";
};

const providerSchema = z
  .preprocess(
    normalizeProviderValue,
    z.enum(["auto", "changellydefi", "omnibridge", "bridgers", "sushi", "sideshift", "gmx", "xswap"])
  )
  .default("auto");

const defiProviderQuerySchema = z.object({
  provider: providerSchema,
  routeProvider: providerSchema.optional(),
  routedProvider: providerSchema.optional(),
  routeAdapter: z.string().optional(),
  sourceAddress: z.string().optional(),
  fromAddress: z.string().optional(),
  userAddress: z.string().optional(),
  equipmentNo: z.string().optional(),
  sourceType: z.string().optional(),
  sourceFlag: z.string().optional(),
  txHash: z.string().optional(),
  hashIn: z.string().optional(),
  hashOut: z.string().optional(),
  approvalHash: z.string().optional(),
  amountFrom: z.string().optional(),
  amountTo: z.string().optional(),
  tickerFrom: z.string().optional(),
  tickerTo: z.string().optional(),
  networkFrom: z.string().optional(),
  networkTo: z.string().optional(),
}).partial();

const defiSwapsQuerySchema = defiProviderQuerySchema.extend({
  from_token_id: z.string().optional(),
  to_token_id: z.string().optional(),
  from_network_id: z.string().optional(),
  to_network_id: z.string().optional(),
  from_contract_address: z.string().optional(),
  to_contract_address: z.string().optional(),
  swap_created_from: z.string().optional(),
  swap_created_to: z.string().optional(),
  fromTokenId: z.string().optional(),
  toTokenId: z.string().optional(),
  fromNetworkId: z.string().optional(),
  toNetworkId: z.string().optional(),
  fromContractAddress: z.string().optional(),
  toContractAddress: z.string().optional(),
  swapCreatedFrom: z.string().optional(),
  swapCreatedTo: z.string().optional(),
  status: z.string().optional(),
  limit: z.string().optional(),
  offset: z.string().optional(),
});

const estimateSchema = z.object({
  from: currencySchema,
  to: currencySchema,
  amount: amountSchema,
  fixed: z.boolean().default(false),
  reverse: z.boolean().default(false),
  provider: z.enum(["changelly", "kucoin"]).optional(),
});

const rangeSchema = z.object({
  from: currencySchema,
  to: currencySchema,
  fixed: z.boolean().optional(),
  reverse: z.boolean().optional(),
  provider: providerSchema.optional(),
});

const defiQuoteSchema = z.object({
  from: currencySchema,
  to: currencySchema,
  amount: amountSchema,
  provider: providerSchema.optional(),
  routeProvider: providerSchema.optional(),
  routedProvider: providerSchema.optional(),
  routeAdapter: z.string().optional(),
  address: z.string().optional(),
  fromAddress: z.string().optional(),
  toAddress: z.string().optional(),
  refundAddress: z.string().optional(),
  refund_address: z.string().optional(),
  userAddress: z.string().optional(),
  walletAddress: z.string().optional(),
  publicKey: z.string().optional(),
  userSourcePublicKey: z.string().optional(),
  preferWrappedSource: z.boolean().optional(),
  prepareWrappedNative: z.boolean().optional(),
  indicativeQuote: z.boolean().optional(),
  slippage: z.union([z.string(), z.number()]).optional(),
  settleMemo: z.string().optional(),
  refundMemo: z.string().optional(),
  externalId: z.string().optional(),
});

const defiSwapSchema = defiQuoteSchema.extend({
  quote: z.unknown().optional(),
});

const defiApprovalSchema = z.object({
  provider: providerSchema.optional(),
  routeProvider: providerSchema.optional(),
  routedProvider: providerSchema.optional(),
  routeAdapter: z.string().optional(),
  id: z.string().optional(),
  intentId: z.string().optional(),
  intent_id: z.string().optional(),
  approvalType: z.string().optional(),
  approval_type: z.string().optional(),
  signedData: z.unknown().optional(),
  signed_data: z.unknown().optional(),
  sourceAddress: z.string().optional(),
  source_address: z.string().optional(),
  userAddress: z.string().optional(),
  user_address: z.string().optional(),
  fromAddress: z.string().optional(),
  from_address: z.string().optional(),
  status: z.string().optional(),
  statusMessage: z.string().optional(),
  status_message: z.string().optional(),
  hashIn: z.string().optional(),
  hashOut: z.string().optional(),
  approvalHash: z.string().optional(),
  completedAt: z.string().optional(),
  completed_at: z.string().optional(),
  depositTxid: z.unknown().optional(),
  txHash: z.unknown().optional(),
});

const createExchangeSchema = z.object({
  provider: z.enum(["changelly", "kucoin"]).optional(),
  tickerFrom: z.string(),
  providerTickerFrom: z.string().optional(),
  networkFrom: z.string(),
  tickerTo: z.string(),
  providerTickerTo: z.string().optional(),
  networkTo: z.string(),
  amount: amountSchema,
  fixed: z.boolean(),
  reverse: z.boolean(),
  addressTo: z.string().min(4),
  extraIdTo: z.string().optional().nullable(),
  customFee: z.unknown().optional().nullable(),
  userRefundAddress: z.string().optional().nullable(),
  userRefundExtraId: z.string().optional().nullable(),
  rateId: z.string().optional().nullable()
});

module.exports = {
  defiApprovalSchema,
  defiProviderQuerySchema,
  defiSwapsQuerySchema,
  defiQuoteSchema,
  defiSwapSchema,
  estimateSchema,
  rangeSchema,
  createExchangeSchema
};
