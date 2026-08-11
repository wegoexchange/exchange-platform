const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const cefiProvider = require("./changelly");
const { attachAxiosLogging } = require("../utils/requestLogger");
const {
  clean,
  decimalToUnits,
  pairMapFromTokens,
  reconcileUsd,
  toProviderError,
  unitsToDecimal,
} = require("./aggregatorUtils");

const SUSHI_API_BASE = (process.env.SUSHI_API_BASE || "https://api.sushi.com").replace(/\/$/, "");
const SUSHI_BLADE_API_BASE = (process.env.SUSHI_BLADE_API_BASE || "https://blade-api.sushi.com").replace(/\/$/, "");
const SUSHI_API_KEY = process.env.SUSHI_API_KEY || "";
const SUSHI_BLADE_API_KEY = process.env.SUSHI_BLADE_API_KEY || "";
const SUSHI_API_MODE = clean(process.env.SUSHI_API_MODE || "standard");
const SUSHI_DEFAULT_SLIPPAGE = process.env.SUSHI_DEFAULT_SLIPPAGE || "0.005";
const SUSHI_MIN_OUTPUT_RETRY_SLIPPAGE = process.env.SUSHI_MIN_OUTPUT_RETRY_SLIPPAGE || "0.01";
const SUSHI_MIN_OUTPUT_RETRY_BUFFER = Number(process.env.SUSHI_MIN_OUTPUT_RETRY_BUFFER || "0.002");
const SUSHI_MAX_AUTO_SLIPPAGE = Number(process.env.SUSHI_MAX_AUTO_SLIPPAGE || "0.02");
const SUSHI_NATIVE_ADDRESS = "0xEeeeeEeeeEeEeeEeEeEeeEEEeeeeEeeeeeeeEEeE";
const ERC20_APPROVE_SELECTOR = "0x095ea7b3";
const SUSHI_ENABLE_PUBLIC_RPC = clean(process.env.SUSHI_ENABLE_PUBLIC_RPC || "true") !== "false";

const standardApi = axios.create({
  baseURL: SUSHI_API_BASE,
  headers: { Accept: "application/json" },
  timeout: Number(process.env.SUSHI_TIMEOUT_MS || 45000),
});
attachAxiosLogging(standardApi, "sushi");

const bladeApi = axios.create({
  baseURL: SUSHI_BLADE_API_BASE,
  headers: { Accept: "application/json", "Content-Type": "application/json" },
  timeout: Number(process.env.SUSHI_BLADE_TIMEOUT_MS || 45000),
});
attachAxiosLogging(bladeApi, "sushi-blade");

axiosRetry(standardApi, {
  retries: 2,
  retryDelay: axiosRetry.exponentialDelay,
});

axiosRetry(bladeApi, {
  retries: 2,
  retryDelay: axiosRetry.exponentialDelay,
});

const chains = [
  { chainId: 1, network: "eth", label: "Ethereum" },
  { chainId: 137, network: "polygon", label: "Polygon" },
  { chainId: 42161, network: "arbitrum", label: "Arbitrum One" },
  { chainId: 8453, network: "base", label: "Base" },
  { chainId: 10, network: "optimism", label: "Optimism" },
  { chainId: 56, network: "bsc", label: "BNB Smart Chain" },
  { chainId: 43114, network: "avalanche", label: "Avalanche C-Chain" },
];

const rpcUrlsByChain = {
  1: ["https://ethereum-rpc.publicnode.com", "https://cloudflare-eth.com"],
  10: ["https://optimism-rpc.publicnode.com"],
  56: ["https://bsc-rpc.publicnode.com"],
  137: ["https://polygon-bor-rpc.publicnode.com"],
  8453: ["https://base-rpc.publicnode.com"],
  42161: ["https://arbitrum-one-rpc.publicnode.com"],
  43114: ["https://avalanche-c-chain-rpc.publicnode.com"],
};

const rpcEnvKeysByChain = {
  1: ["SUSHI_ETH_RPC_URL", "ETH_RPC_URL", "ETHEREUM_RPC_URL"],
  10: ["SUSHI_OPTIMISM_RPC_URL", "OPTIMISM_RPC_URL"],
  56: ["SUSHI_BSC_RPC_URL", "BSC_RPC_URL"],
  137: ["SUSHI_POLYGON_RPC_URL", "POLYGON_RPC_URL"],
  8453: ["SUSHI_BASE_RPC_URL", "BASE_RPC_URL"],
  42161: ["SUSHI_ARBITRUM_RPC_URL", "ARBITRUM_RPC_URL"],
  43114: ["SUSHI_AVALANCHE_RPC_URL", "AVALANCHE_RPC_URL", "AVAX_RPC_URL"],
};

const tokenDefinitions = [
  { chainId: 1, network: "eth", ticker: "eth", name: "Ether", decimals: 18, native: true },
  { chainId: 1, network: "eth", ticker: "weth", name: "Wrapped Ether", decimals: 18, address: "0xC02aaA39b223FE8D0A0e5C4F27eAD9083C756Cc2" },
  { chainId: 1, network: "eth", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48" },
  { chainId: 1, network: "eth", ticker: "usdt", name: "Tether USD", decimals: 6, address: "0xdAC17F958D2ee523a2206206994597C13D831ec7" },
  { chainId: 1, network: "eth", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0x6B175474E89094C44Da98b954EedeAC495271d0F" },
  { chainId: 1, network: "eth", ticker: "wbtc", name: "Wrapped BTC", decimals: 8, address: "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599" },
  { chainId: 1, network: "eth", ticker: "sushi", name: "Sushi Token", decimals: 18, address: "0x6B3595068778DD592e39A122f4f5a5cF09C90fE2" },
  { chainId: 1, network: "eth", ticker: "uni", name: "Uniswap", decimals: 18, address: "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984" },

  { chainId: 137, network: "polygon", ticker: "pol", name: "Polygon Ecosystem Token", decimals: 18, native: true },
  { chainId: 137, network: "polygon", ticker: "wpol", name: "Wrapped POL", decimals: 18, address: "0x0000000000000000000000000000000000001010" },
  { chainId: 137, network: "polygon", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359" },
  { chainId: 137, network: "polygon", ticker: "usdt", name: "Tether USD", decimals: 6, address: "0xc2132D05D31c914a87C6611C10748AaCBaB04ee" },
  { chainId: 137, network: "polygon", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063" },
  { chainId: 137, network: "polygon", ticker: "weth", name: "Wrapped Ether", decimals: 18, address: "0x7ceB23fD6bC0adD59E62ac25578270cFf1b9f619" },
  { chainId: 137, network: "polygon", ticker: "wbtc", name: "Wrapped BTC", decimals: 8, address: "0x1BFD67037B42Cf73acF2047067bd4F2C47D9BfD6" },
  { chainId: 137, network: "polygon", ticker: "sushi", name: "Sushi Token", decimals: 18, address: "0x0b3F868E0BE5597D5DB7fEB59E1CADBb0fdDa50a" },

  { chainId: 42161, network: "arbitrum", ticker: "eth", name: "Ether", decimals: 18, native: true },
  { chainId: 42161, network: "arbitrum", ticker: "weth", name: "Wrapped Ether", decimals: 18, address: "0x82aF49447D8a07e3bd95BD0d56f35241523fBab1" },
  { chainId: 42161, network: "arbitrum", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0xaf88d065e77c8cC2239327C5EDb3A432268e5831" },
  { chainId: 42161, network: "arbitrum", ticker: "usdt", name: "Tether USD", decimals: 6, address: "0xFd086bC7CD5C481DCC9C85ebE478A1C0b69FCbb9" },
  { chainId: 42161, network: "arbitrum", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1" },
  { chainId: 42161, network: "arbitrum", ticker: "wbtc", name: "Wrapped BTC", decimals: 8, address: "0x2f2a2543B76A4166549F7aaB2e75Bef0aefC5B0f" },

  { chainId: 8453, network: "base", ticker: "eth", name: "Ether", decimals: 18, native: true },
  { chainId: 8453, network: "base", ticker: "weth", name: "Wrapped Ether", decimals: 18, address: "0x4200000000000000000000000000000000000006" },
  { chainId: 8453, network: "base", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0x833589fCD6eDb6E08f4c7C32D4f71b54bdA02913" },
  { chainId: 8453, network: "base", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0x50c5725949A6F0c72E6C4a641F24049A917DB0Cb" },

  { chainId: 10, network: "optimism", ticker: "eth", name: "Ether", decimals: 18, native: true },
  { chainId: 10, network: "optimism", ticker: "weth", name: "Wrapped Ether", decimals: 18, address: "0x4200000000000000000000000000000000000006" },
  { chainId: 10, network: "optimism", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0x0b2C639c533813f4Aa9D7837CAf62653d097Ff85" },
  { chainId: 10, network: "optimism", ticker: "usdt", name: "Tether USD", decimals: 6, address: "0x94b008aD8eF9b60f8c3D03D87fF3169dFAc3bFf" },
  { chainId: 10, network: "optimism", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0xDA10009cBd5D07dd0CeCc66161FC93D7c9000da1" },

  { chainId: 56, network: "bsc", ticker: "bnb", name: "BNB", decimals: 18, native: true },
  { chainId: 56, network: "bsc", ticker: "wbnb", name: "Wrapped BNB", decimals: 18, address: "0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c" },
  { chainId: 56, network: "bsc", ticker: "usdc", name: "USD Coin", decimals: 18, address: "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d" },
  { chainId: 56, network: "bsc", ticker: "usdt", name: "Tether USD", decimals: 18, address: "0x55d398326f99059fF775485246999027B3197955" },
  { chainId: 56, network: "bsc", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3" },

  { chainId: 43114, network: "avalanche", ticker: "avax", name: "Avalanche", decimals: 18, native: true },
  { chainId: 43114, network: "avalanche", ticker: "wavax", name: "Wrapped AVAX", decimals: 18, address: "0xB31f66AA3C1e785363F0875A1B74E27b85FD66c7" },
  { chainId: 43114, network: "avalanche", ticker: "usdc", name: "USD Coin", decimals: 6, address: "0xB97EF9Ef8734C71904D8002F8b6Bc66Dd9c48a6E" },
  { chainId: 43114, network: "avalanche", ticker: "usdt", name: "Tether USD", decimals: 6, address: "0x9702230A8Ea53601f5cD2dc00fDBc13d4dF4A8c7" },
  { chainId: 43114, network: "avalanche", ticker: "dai", name: "Dai Stablecoin", decimals: 18, address: "0xd586E7F844cEa2F87f50152665BCbc2C279D8d70" },
];

const cleanAddress = (value) => String(value || "").trim();

const normalizeToken = (definition) => {
  const address = definition.native ? "" : cleanAddress(definition.address);

  return {
    ticker: clean(definition.ticker),
    network: clean(definition.network),
    providerTicker: definition.native ? SUSHI_NATIVE_ADDRESS : address,
    name: definition.name,
    image: "",
    enabled: true,
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: definition.chainId,
    contractAddress: address,
    decimals: definition.decimals,
    provider: "sushi",
    raw: {
      chainId: definition.chainId,
      address: definition.native ? SUSHI_NATIVE_ADDRESS : address,
      native: Boolean(definition.native),
    },
  };
};

const tokens = tokenDefinitions.map(normalizeToken);

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("Sushi Error:", err?.response?.data || err.details || err.message);
    throw toProviderError("Sushi", err);
  }
};

const sameChain = (from = {}, to = {}) =>
  Number(from.chainId || from.raw?.chainId) === Number(to.chainId || to.raw?.chainId);

const tokenAddress = (currency = {}) =>
  cleanAddress(currency.raw?.address || currency.contractAddress || currency.providerTicker) ||
  SUSHI_NATIVE_ADDRESS;

const tokenSymbol = (currency = {}) =>
  String(currency.raw?.symbol || currency.ticker || "").trim().toUpperCase();

const amountInUnits = (payload = {}) => decimalToUnits(payload.amount, payload.from?.decimals || 18);

const slippageNumber = (value, fallback = SUSHI_DEFAULT_SLIPPAGE) => {
  const number = Number(value);
  if (Number.isFinite(number) && number > 0) return number;

  const fallbackNumber = Number(fallback);
  return Number.isFinite(fallbackNumber) && fallbackNumber > 0 ? fallbackNumber : 0.005;
};

const formatSlippage = (value) => {
  const number = slippageNumber(value);
  return Number(number.toFixed(6)).toString();
};

const quoteParams = (payload = {}, overrides = {}) => {
  const params = {
    tokenIn: tokenAddress(payload.from),
    tokenOut: tokenAddress(payload.to),
    amount: amountInUnits(payload),
    maxSlippage: formatSlippage(overrides.slippage ?? payload.slippage ?? SUSHI_DEFAULT_SLIPPAGE),
  };

  if (payload.referrer || process.env.SUSHI_REFERRER) {
    params.referrer = payload.referrer || process.env.SUSHI_REFERRER;
  }

  if (SUSHI_API_KEY) {
    params.apiKey = SUSHI_API_KEY;
  }

  return params;
};

const toRpcQuantity = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  if (!text) return undefined;
  if (/^0x[0-9a-f]+$/i.test(text)) return text;
  if (!/^\d+$/.test(text)) return text;
  return `0x${BigInt(text).toString(16)}`;
};

const normalizeTx = (tx = {}, fallbackFrom = "") => {
  const normalized = {
    from: tx.from || fallbackFrom || undefined,
    to: tx.to,
    data: tx.data,
    value: toRpcQuantity(tx.value || "0"),
    gas: toRpcQuantity(tx.gas),
    gasPrice: toRpcQuantity(tx.gasPrice),
    maxFeePerGas: toRpcQuantity(tx.maxFeePerGas),
    maxPriorityFeePerGas: toRpcQuantity(tx.maxPriorityFeePerGas),
    nonce: toRpcQuantity(tx.nonce),
    chainId: toRpcQuantity(tx.chainId),
  };

  return Object.fromEntries(
    Object.entries(normalized).filter(([, value]) => value !== undefined && value !== null && value !== "")
  );
};

const uint256CallParam = (value) => {
  const text = String(value || "0").trim();
  const units = /^0x[0-9a-f]+$/i.test(text)
    ? BigInt(text)
    : /^\d+$/.test(text)
      ? BigInt(text)
      : 0n;

  return units.toString(16).padStart(64, "0");
};

const evmAddressCallParam = (address = "") =>
  String(address || "").trim().replace(/^0x/i, "").padStart(64, "0");

const isInsufficientAllowanceError = (err) =>
  clean(err?.response?.data?.type).includes("insufficient-allowance") ||
  clean(err?.response?.data?.title).includes("insufficient allowance") ||
  clean(err?.response?.data?.code) === "422-04";

const isMinOutputViolationError = (err) =>
  clean(err?.response?.data?.type).includes("min-output-violation") ||
  clean(err?.response?.data?.title).includes("minimum output violation") ||
  clean(err?.response?.data?.code) === "422-06";

const minOutputRetrySlippage = (err, payload = {}) => {
  const body = err?.response?.data || {};
  const current = slippageNumber(payload.slippage || SUSHI_DEFAULT_SLIPPAGE);
  const configuredRetry = slippageNumber(SUSHI_MIN_OUTPUT_RETRY_SLIPPAGE, current);
  const providerSlippage = Math.abs(Number(body.totalSlippage ?? body.routeSlippage ?? 0));
  const requiredRetry =
    Number.isFinite(providerSlippage) && providerSlippage > 0
      ? providerSlippage + SUSHI_MIN_OUTPUT_RETRY_BUFFER
      : 0;
  const maxAuto = Number.isFinite(SUSHI_MAX_AUTO_SLIPPAGE) && SUSHI_MAX_AUTO_SLIPPAGE > 0
    ? SUSHI_MAX_AUTO_SLIPPAGE
    : 0.02;
  const retry = Math.min(Math.max(current, configuredRetry, requiredRetry), maxAuto);

  return retry > current + 0.000001 ? formatSlippage(retry) : "";
};

const rawQuoteFromPayload = (payload = {}) =>
  payload.quote?.quote || payload.quote?.raw?.quote || payload.quote || {};

const expectedApprovalAmount = (err, payload = {}) => {
  const expected = String(err?.response?.data?.expected || "").trim();
  return /^\d+$/.test(expected) ? expected : amountInUnits(payload);
};

const approvalSpender = (err) => String(err?.response?.data?.spender || "").trim();

const buildAllowanceApprovalOrder = async (err, payload = {}) => {
  const sender = payload.fromAddress || payload.userAddress || payload.sourceAddress;
  const recipient = payload.toAddress || payload.address || payload.walletAddress;
  const spender = approvalSpender(err);
  const token = tokenAddress(payload.from);
  const amount = expectedApprovalAmount(err, payload);
  const id = `sushi-approval-${Date.now()}`;
  const quote = await normalizeQuote(rawQuoteFromPayload(payload), payload, "standard").catch(async () => ({
    amountFrom: String(payload.amount || ""),
    amountTo: "",
    estimatedAmount: "",
    fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
    toUsd: "0.00",
    raw: rawQuoteFromPayload(payload),
  }));

  if (!/^0x[0-9a-fA-F]{40}$/.test(spender) || !/^0x[0-9a-fA-F]{40}$/.test(token)) {
    throw err;
  }

  const approvalTx = normalizeTx(
    {
      from: sender,
      to: token,
      data: `${ERC20_APPROVE_SELECTOR}${evmAddressCallParam(spender)}${uint256CallParam(amount)}`,
      value: "0",
      chainId: payload.from?.chainId || payload.from?.raw?.chainId,
    },
    sender
  );

  return {
    id,
    intentId: id,
    provider: "sushi",
    type: "defi",
    status: "waiting",
    amountFrom: quote.amountFrom || String(payload.amount || ""),
    amountTo: quote.amountTo || quote.estimatedAmount || "0",
    tickerFrom: clean(payload.from?.ticker),
    providerTickerFrom: token,
    networkFrom: clean(payload.from?.network),
    tickerTo: clean(payload.to?.ticker),
    providerTickerTo: tokenAddress(payload.to),
    networkTo: clean(payload.to?.network),
    addressFrom: token,
    addressTo: recipient || "",
    approvalType: "token-approval",
    paramsToSign: approvalTx,
    txData: approvalTx,
    quote: rawQuoteFromPayload(payload),
    statusMessage: "Approve the source token allowance, then the Sushi swap transaction will be prepared.",
    raw: {
      api: "standard",
      stage: "token-approval",
      spender,
      approvalToken: token,
      approvalAmount: amount,
      approvalError: err.response?.data,
      pendingSwapPayload: payload,
    },
  };
};

const usdAmount = async (currency, amount) => {
  try {
    const chainId = Number(currency.chainId || currency.raw?.chainId);
    const address = encodeURIComponent(tokenAddress(currency));
    const response = await standardApi.get(`/price/v1/${chainId}/${address}`);
    const price = Number(response.data);
    const quantity = Number(amount);

    if (Number.isFinite(price) && Number.isFinite(quantity) && quantity > 0) {
      return (price * quantity).toFixed(2);
    }
  } catch {
    // Fall through to the app's existing USD helper when Sushi has no price.
  }

  return cefiProvider.getUsdAmountForCurrency(currency, amount);
};

const normalizeQuote = async (quote = {}, payload = {}, api = "standard") => {
  const status = String(quote.status || "Success");

  if (status !== "Success") {
    return {
      unavailable: true,
      message:
        status === "Partial"
          ? "Sushi found only a partial route for this amount."
          : "Sushi could not find a route for this pair.",
      estimatedAmount: "",
      amountFrom: String(payload.amount || ""),
      amountTo: "",
      fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
      toUsd: "0.00",
      provider: "sushi",
      raw: { api, quote },
    };
  }

  const outputUnits = String(
    quote.assumedAmountOut ||
      quote.output_amount ||
      quote.outputAmount ||
      quote.amountOut ||
      "0"
  );
  const amountTo = unitsToDecimal(outputUnits, payload.to?.decimals || 18);
  const [fromUsd, toUsdRaw] = await Promise.all([
    usdAmount(payload.from, payload.amount),
    usdAmount(payload.to, amountTo),
  ]);
  const usd = reconcileUsd(fromUsd, toUsdRaw);

  return {
    estimatedAmount: amountTo,
    amountFrom: String(payload.amount || ""),
    amountTo,
    fromUsd: usd.fromUsd,
    toUsd: usd.toUsd,
    rateId: quote.id || quote.quoteId || quote.quote_id || "",
    provider: "sushi",
    raw: { api, quote },
  };
};

const bladeHeaders = () => {
  if (!SUSHI_BLADE_API_KEY) {
    throw {
      status: 500,
      message: "SUSHI_BLADE_API_KEY is required to use Sushi Blade RFQ.",
    };
  }

  return {
    "x-api-key": SUSHI_BLADE_API_KEY,
  };
};

const shouldUseBlade = (payload = {}) =>
  clean(payload.sushiApi || payload.api || payload.routeApi) === "blade" ||
  payload.useBlade === true ||
  SUSHI_API_MODE === "blade";

const getStandardQuote = async (payload = {}) => {
  if (!sameChain(payload.from, payload.to)) {
    return {
      unavailable: true,
      message: "Sushi supports same-chain DeFi swaps only.",
      estimatedAmount: "",
      amountFrom: String(payload.amount || ""),
      amountTo: "",
      fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
      toUsd: "0.00",
      provider: "sushi",
    };
  }

  const chainId = Number(payload.from.chainId || payload.from.raw?.chainId);
  const response = await standardApi.get(`/quote/v7/${chainId}`, {
    params: quoteParams(payload),
  });

  return normalizeQuote(response.data, payload, "standard");
};

const getBladeQuote = async (payload = {}) => {
  if (!sameChain(payload.from, payload.to)) {
    return {
      unavailable: true,
      message: "Sushi Blade RFQ supports same-chain swaps only.",
      estimatedAmount: "",
      amountFrom: String(payload.amount || ""),
      amountTo: "",
      fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
      toUsd: "0.00",
      provider: "sushi",
    };
  }

  const chainId = Number(payload.from.chainId || payload.from.raw?.chainId);
  const response = await bladeApi.get(`/rfq/v2/quote/${chainId}`, {
    headers: bladeHeaders(),
    params: {
      input_amount: amountInUnits(payload),
      input_asset_symbol: tokenSymbol(payload.from),
      output_asset_symbol: tokenSymbol(payload.to),
      time_in_seconds: payload.bladeQuoteSeconds || process.env.SUSHI_BLADE_QUOTE_SECONDS || undefined,
      pool_address: payload.bladePoolAddress || process.env.SUSHI_BLADE_POOL_ADDRESS || undefined,
    },
  });

  return normalizeQuote(response.data, payload, "blade");
};

const getQuote = (payload) =>
  handle(() => (shouldUseBlade(payload) ? getBladeQuote(payload) : getStandardQuote(payload)));

const getPairs = () =>
  handle(async () => {
    const map = {};
    const tokensByChain = tokens.reduce((groups, token) => {
      const chainId = String(token.chainId);
      groups[chainId] ||= [];
      groups[chainId].push(token);
      return groups;
    }, {});

    Object.values(tokensByChain).forEach((chainTokens) => {
      Object.assign(map, pairMapFromTokens(chainTokens));
    });

    return map;
  });

const getTokens = () => handle(async () => tokens);

const getRanges = () =>
  handle(async () => ({
    min: "0",
    max: "",
  }));

const getNetworks = () =>
  handle(async () =>
    chains.map((chain) => ({
      id: chain.chainId,
      chainId: chain.chainId,
      network: chain.network,
      name: chain.label,
    }))
  );

const normalizeSwap = async (swap = {}, payload = {}, api = "standard", meta = {}) => {
  const quote = await normalizeQuote(swap, payload, api);
  const tx = normalizeTx(swap.tx || swap.transaction || swap, payload.fromAddress || payload.userAddress || "");
  const id = swap.id || swap.quoteId || swap.quote_id || `sushi-${Date.now()}`;

  return {
    id,
    intentId: id,
    provider: "sushi",
    type: "defi",
    status: "waiting",
    amountFrom: quote.amountFrom || String(payload.amount || ""),
    amountTo: quote.amountTo || "0",
    tickerFrom: clean(payload.from?.ticker),
    providerTickerFrom: tokenAddress(payload.from),
    networkFrom: clean(payload.from?.network),
    tickerTo: clean(payload.to?.ticker),
    providerTickerTo: tokenAddress(payload.to),
    networkTo: clean(payload.to?.network),
    addressFrom: tx.to || "",
    addressTo: payload.toAddress || payload.address || payload.walletAddress || "",
    approvalType: "transaction",
    paramsToSign: tx,
    txData: tx,
    quote: payload.quote?.quote || payload.quote || swap,
    raw: { api, stage: "swap-transaction", swap, ...meta },
  };
};

const createStandardSwap = async (payload = {}) => {
  const sender = payload.fromAddress || payload.userAddress || payload.sourceAddress;
  const recipient = payload.toAddress || payload.address || payload.walletAddress;

  if (!sender) {
    throw {
      status: 400,
      message: "Source wallet address is required for a Sushi swap transaction.",
    };
  }

  if (!recipient) {
    throw {
      status: 400,
      message: "Recipient wallet address is required for a Sushi swap transaction.",
    };
  }

  const chainId = Number(payload.from.chainId || payload.from.raw?.chainId);
  let response;
  let usedSlippage = formatSlippage(payload.slippage || SUSHI_DEFAULT_SLIPPAGE);
  const requestSwap = (slippage) =>
    standardApi.get(`/swap/v7/${chainId}`, {
      params: {
        ...quoteParams(payload, { slippage }),
        sender,
        recipient,
        simulate: payload.simulate ?? true,
      },
    });

  try {
    response = await requestSwap(usedSlippage);
  } catch (err) {
    if (isInsufficientAllowanceError(err)) {
      return buildAllowanceApprovalOrder(err, payload);
    }

    if (isMinOutputViolationError(err)) {
      const retrySlippage = minOutputRetrySlippage(err, payload);
      if (retrySlippage) {
        try {
          usedSlippage = retrySlippage;
          response = await requestSwap(retrySlippage);
        } catch (retryErr) {
          if (isInsufficientAllowanceError(retryErr)) {
            return buildAllowanceApprovalOrder(retryErr, payload);
          }

          throw retryErr;
        }
      } else {
        throw err;
      }
    } else {
      throw err;
    }
  }

  return normalizeSwap(response.data, payload, "standard", {
    slippage: usedSlippage,
    minOutputRetry: usedSlippage !== formatSlippage(payload.slippage || SUSHI_DEFAULT_SLIPPAGE),
  });
};

const createBladeSwap = async (payload = {}) => {
  const quote = payload.quote?.quote || payload.quote?.raw?.quote || payload.quote || {};
  const sender = payload.fromAddress || payload.userAddress || payload.sourceAddress;
  const recipient = payload.toAddress || payload.address || payload.walletAddress;
  const quoteId = quote.id || quote.quoteId || quote.quote_id || payload.rateId;

  if (!quoteId) {
    throw {
      status: 400,
      message: "A fresh Sushi Blade quote is required before creating the swap transaction.",
    };
  }

  if (!recipient) {
    throw {
      status: 400,
      message: "Recipient wallet address is required for a Sushi Blade swap.",
    };
  }

  const response = await bladeApi.post(
    "/rfq/sign",
    {
      quote_id: quoteId,
      destination_address: recipient,
      sender_address: sender || recipient,
      calldata: true,
      native_input: !payload.from?.contractAddress,
      native_output: !payload.to?.contractAddress,
    },
    { headers: bladeHeaders() }
  );
  const signed = response.data || {};
  const tx = {
    from: sender || undefined,
    to: signed.clipper_exchange_address,
    data: signed.calldata,
    value: !payload.from?.contractAddress ? signed.input_amount : "0",
  };

  return normalizeSwap(
    {
      status: "Success",
      ...signed,
      assumedAmountOut: signed.output_amount,
      tx,
    },
    payload,
    "blade"
  );
};

const orderCache = new Map();

const cacheOrder = (order) => {
  if (order?.id) orderCache.set(String(order.id), order);
  if (order?.intentId) orderCache.set(String(order.intentId), order);
  return order;
};

const isTokenApprovalOrder = (order = {}) => clean(order.raw?.stage) === "token-approval";
const isSwapTransactionOrder = (order = {}) => clean(order.raw?.stage) === "swap-transaction";

const normalizeOrderUpdateStatus = (status) => {
  const value = clean(status);

  if (["finished", "complete", "completed", "success", "succeeded"].includes(value)) return "finished";
  if (["failed", "fail", "error"].includes(value)) return "failed";
  if (["exchanging", "exchange", "processing"].includes(value)) return "exchanging";
  if (["confirming", "confirmation", "confirmed"].includes(value)) return "confirming";
  if (["waiting", "pending"].includes(value)) return "waiting";

  return "";
};

const chainIdForOrder = (order = {}) => {
  const direct = Number(order.chainId || order.raw?.chainId || order.raw?.swap?.chainId);
  if (Number.isFinite(direct) && direct > 0) return direct;

  const network = clean(order.networkFrom || order.tickerFrom);
  const chain = chains.find((item) => item.network === network);
  return chain?.chainId || 0;
};

const envRpcUrls = (chainId) => [
  process.env.SUSHI_EVM_RPC_URL,
  process.env.EVM_RPC_URL,
  process.env.ETHEREUM_RPC_URL,
  process.env.SUSHI_EVM_RPC_URLS,
  process.env.EVM_RPC_URLS,
  process.env[`SUSHI_RPC_URL_${chainId}`],
  ...(rpcEnvKeysByChain[chainId] || []).map((key) => process.env[key]),
];

const splitRpcUrls = (value) =>
  String(value || "")
    .split(",")
    .map((url) => url.trim())
    .filter(Boolean);

const rpcUrlsForOrder = (order = {}) => {
  const chainId = chainIdForOrder(order);
  const configured = envRpcUrls(chainId).flatMap(splitRpcUrls);
  const defaults = SUSHI_ENABLE_PUBLIC_RPC ? rpcUrlsByChain[chainId] || [] : [];

  return Array.from(new Set([...configured, ...defaults]));
};

const readTransactionReceipt = async (order = {}, hash = "") => {
  if (!/^0x[0-9a-f]{64}$/i.test(String(hash || ""))) return null;

  for (const rpcUrl of rpcUrlsForOrder(order)) {
    try {
      const response = await axios.post(
        rpcUrl,
        {
          jsonrpc: "2.0",
          id: Date.now(),
          method: "eth_getTransactionReceipt",
          params: [hash],
        },
        {
          headers: { "Content-Type": "application/json" },
          timeout: Number(process.env.SUSHI_RPC_TIMEOUT_MS || 8000),
        }
      );

      if (response.data?.result) return response.data.result;
    } catch {
      // Try the next configured RPC endpoint.
    }
  }

  return null;
};

const receiptStatus = (receipt = {}) => {
  const status = clean(receipt.status);
  if (!status || status === "0x1" || status === "1") return "finished";
  if (status === "0x0" || status === "0") return "failed";
  return "";
};

const finalizeOrderFromReceipt = async (order = {}) => {
  const currentStatus = clean(order.status);
  if (["finished", "failed"].includes(currentStatus)) return order;
  if (isTokenApprovalOrder(order)) return order;
  if (!isSwapTransactionOrder(order) && clean(order.approvalType) !== "transaction") return order;

  const hash = String(order.hashIn || order.approvalHash || "").trim();
  const receipt = await readTransactionReceipt(order, hash);
  if (!receipt) return order;

  const nextStatus = receiptStatus(receipt);
  if (!nextStatus) return order;

  return cacheOrder({
    ...order,
    hashIn: order.hashIn || hash,
    hashOut: nextStatus === "finished" ? order.hashOut || hash : order.hashOut || "",
    completedAt: nextStatus === "finished" ? order.completedAt || new Date().toISOString() : order.completedAt || "",
    status: nextStatus,
    statusMessage:
      nextStatus === "finished"
        ? "Sushi swap completed."
        : "The Sushi swap transaction failed on-chain.",
    raw: {
      ...(order.raw || {}),
      receipt,
    },
  });
};

const restoreOrderFromContext = (id, context = {}) => {
  const hash = String(context.hashIn || context.approvalHash || context.txHash || "").trim();
  if (!hash) return null;

  return {
    id: String(id || context.intentId || context.id || ""),
    intentId: String(context.intentId || context.id || id || ""),
    provider: "sushi",
    type: "defi",
    status: "confirming",
    amountFrom: String(context.amountFrom || "0"),
    amountTo: String(context.amountTo || "0"),
    tickerFrom: clean(context.tickerFrom),
    tickerTo: clean(context.tickerTo),
    networkFrom: clean(context.networkFrom || context.tickerFrom),
    networkTo: clean(context.networkTo || context.tickerTo),
    hashIn: hash,
    hashOut: String(context.hashOut || ""),
    approvalHash: hash,
    approvalType: "transaction",
    statusMessage: "Sushi swap transaction submitted. Waiting for network confirmation.",
    raw: {
      stage: "swap-transaction",
      restoredFromPoll: true,
    },
  };
};

const withCachedId = (order = {}, cached = {}) => ({
  ...order,
  id: cached.id || order.id,
  intentId: cached.intentId || cached.id || order.intentId || order.id,
});

const prepareApprovedSwapOrder = async (cached) => {
  const payload = {
    ...(cached.raw?.pendingSwapPayload || {}),
    intentId: cached.intentId || cached.id,
  };
  const swapOrder = withCachedId(await createStandardSwap(payload), cached);

  return {
    ...swapOrder,
    approvalHash: "",
    hashIn: "",
    status: "waiting",
    statusMessage: "Token allowance approved. Confirm the Sushi swap transaction in your wallet.",
    raw: {
      ...(swapOrder.raw || {}),
      stage: "swap-transaction",
      tokenApprovalHash: cached.approvalHash || cached.hashIn || "",
      pendingSwapPayload: payload,
    },
  };
};

const createSwap = (payload) =>
  handle(async () => {
    const order = shouldUseBlade(payload) || payload.quote?.api === "blade"
      ? await createBladeSwap(payload)
      : await createStandardSwap(payload);

    return cacheOrder(order);
  });

const getExchange = (id, context = {}) =>
  handle(async () => {
    const cached = orderCache.get(String(id));

    if (cached) {
      if (isTokenApprovalOrder(cached) && cached.approvalHash) {
        try {
          const swapOrder = await prepareApprovedSwapOrder(cached);
          return cacheOrder(swapOrder);
        } catch (err) {
          if (isInsufficientAllowanceError(err)) {
            return {
              ...cached,
              status: "confirming",
              statusMessage: "Waiting for the token allowance transaction to confirm on-chain.",
            };
          }

          return {
            ...cached,
            status: "confirming",
            statusMessage:
              err?.message ||
              "Token approval was submitted, but Sushi has not returned the swap transaction yet.",
          };
        }
      }

      return finalizeOrderFromReceipt(cached);
    }

    const restored = restoreOrderFromContext(id, context);
    if (restored) {
      return cacheOrder(await finalizeOrderFromReceipt(restored));
    }

    return {
      id: String(id || ""),
      intentId: String(id || ""),
      provider: "sushi",
      type: "defi",
      status: "waiting",
      amountFrom: "0",
      amountTo: "0",
      tickerFrom: "",
      tickerTo: "",
      networkFrom: "",
      networkTo: "",
      statusMessage:
        "Sushi swaps execute directly from the connected wallet. Reopen the exchange from the original browser session if this status was restored after a backend restart.",
      stale: true,
      raw: {},
    };
  });

const addApproval = (payload) =>
  handle(async () => {
    const id = String(payload.intentId || payload.intent_id || payload.id || "");
    const hash = String(
      payload.signedData ||
        payload.signed_data ||
        payload.txHash ||
        payload.hashIn ||
        payload.approvalHash ||
        ""
    );
    const cached = orderCache.get(id);
    const statusUpdate = normalizeOrderUpdateStatus(payload.status);
    const nextStatus = statusUpdate || (clean(cached?.status) === "finished" ? "finished" : "confirming");
    const nextStatusMessage =
      payload.statusMessage ||
      payload.status_message ||
      (nextStatus === "finished"
        ? "Sushi swap completed."
        : nextStatus === "failed"
          ? "The Sushi swap transaction failed on-chain."
          : isTokenApprovalOrder(cached)
            ? "Token approval submitted. Waiting for Sushi to prepare the swap transaction."
            : "Sushi swap transaction submitted. Waiting for network confirmation.");

    if (cached) {
      cacheOrder({
        ...cached,
        hashIn: payload.hashIn || cached.hashIn || hash,
        hashOut: payload.hashOut || cached.hashOut || (nextStatus === "finished" ? hash : ""),
        approvalHash: payload.approvalHash || cached.approvalHash || hash,
        completedAt: payload.completedAt || payload.completed_at || cached.completedAt || (nextStatus === "finished" ? new Date().toISOString() : ""),
        status: nextStatus,
        statusMessage: nextStatusMessage,
      });
    } else if (id) {
      cacheOrder({
        id,
        intentId: id,
        provider: "sushi",
        type: "defi",
        hashIn: payload.hashIn || hash,
        hashOut: payload.hashOut || (nextStatus === "finished" ? hash : ""),
        approvalHash: payload.approvalHash || hash,
        completedAt: payload.completedAt || payload.completed_at || (nextStatus === "finished" ? new Date().toISOString() : ""),
        status: nextStatus,
        statusMessage: nextStatusMessage,
        raw: { stage: "swap-transaction" },
      });
    }

    return {
      id,
      intentId: id,
      accepted: true,
      txHash: hash,
      hashIn: payload.hashIn || hash,
      hashOut: payload.hashOut || (nextStatus === "finished" ? hash : ""),
      approvalHash: payload.approvalHash || hash,
      completedAt: payload.completedAt || payload.completed_at || "",
      status: nextStatus,
      statusMessage: nextStatusMessage,
    };
  });

const getHealth = () =>
  handle(async () => ({
    provider: "sushi",
    ok: true,
    apiMode: SUSHI_API_MODE,
  }));

module.exports = {
  getHealth,
  getNetworks,
  getTokens,
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  addApproval,
};
