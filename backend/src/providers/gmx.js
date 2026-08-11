const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const cefiProvider = require("./changelly");
const { attachAxiosLogging } = require("../utils/requestLogger");
const {
  clean,
  reconcileUsd,
  toProviderError,
  tokenKey,
} = require("./aggregatorUtils");

const PROVIDER = "gmx";
const DEFAULT_TIMEOUT_MS = Number(process.env.GMX_TIMEOUT_MS || 30000);
const TOKEN_CACHE_TTL = Number(process.env.GMX_TOKEN_CACHE_TTL_MS || 5 * 60 * 1000);
const PAIR_CACHE_TTL = Number(process.env.GMX_PAIR_CACHE_TTL_MS || 60 * 1000);

const chains = [
  {
    chainId: 42161,
    network: "arbitrum",
    label: "Arbitrum One",
    baseUrl: process.env.GMX_ARBITRUM_API_BASE || "https://arbitrum.gmxapi.io/v1",
  },
  {
    chainId: 43114,
    network: "avalanche",
    label: "Avalanche C-Chain",
    baseUrl: process.env.GMX_AVALANCHE_API_BASE || "https://avalanche.gmxapi.io/v1",
  },
];

const clients = new Map();
let tokenCache = null;
let tokenCacheAt = 0;
let tradableTokenCache = null;
let tradableTokenCacheAt = 0;
let pairCache = null;
let pairCacheAt = 0;

const apiForChain = (chain) => {
  const baseURL = String(chain.baseUrl || "").replace(/\/$/, "");

  if (!clients.has(baseURL)) {
    const api = axios.create({
      baseURL,
      headers: { Accept: "application/json" },
      timeout: DEFAULT_TIMEOUT_MS,
    });

    attachAxiosLogging(api, `gmx-${chain.network}`);
    axiosRetry(api, {
      retries: 2,
      retryDelay: axiosRetry.exponentialDelay,
      retryCondition: (error) => {
        const status = error.response?.status;
        return !error.response || status === 429 || (status >= 500 && status < 600);
      },
    });

    clients.set(baseURL, api);
  }

  return clients.get(baseURL);
};

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("GMX Error:", err?.response?.data || err.details || err.message);
    throw toProviderError("GMX", err);
  }
};

const isPlaceholderAddress = (address = "") =>
  !address || String(address).includes("<") || String(address).includes(">");

const normalizeToken = (token = {}, chain) => {
  const symbol = clean(token.symbol || token.assetSymbol || token.baseSymbol);
  const address = isPlaceholderAddress(token.address) ? "" : String(token.address || "").trim();
  const isNative = Boolean(token.isNative);

  return {
    ticker: symbol,
    network: chain.network,
    providerTicker: isNative ? "0x0000000000000000000000000000000000000000" : address || symbol,
    name: token.name || symbol.toUpperCase(),
    image: token.imageUrl || "",
    enabled: !token.isTempHidden && Boolean(symbol),
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: chain.chainId,
    contractAddress: isNative ? "" : address,
    decimals: Number.isInteger(Number(token.decimals)) ? Number(token.decimals) : 18,
    provider: PROVIDER,
    raw: {
      ...token,
      chainId: chain.chainId,
      network: chain.network,
      source: "gmx",
    },
  };
};

const loadTokensForChain = async (chain) => {
  const response = await apiForChain(chain).get("/tokens");
  const tokens = Array.isArray(response.data) ? response.data : response.data?.tokens || [];

  return tokens
    .map((token) => normalizeToken(token, chain))
    .filter((token) => token.enabled && token.ticker);
};

const getTokens = () =>
  handle(async () => {
    const now = Date.now();
    if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) return tokenCache;

    const results = await Promise.all(chains.map(loadTokensForChain));
    tokenCache = results.flat();
    tokenCacheAt = now;

    return tokenCache;
  });

const normalizePair = (pair = {}, chain) => {
  const productType = clean(pair.product_type || pair.productType);
  const base = clean(pair.base_currency || pair.baseCurrency);
  const target = clean(pair.target_currency || pair.targetCurrency);
  const price = Number(pair.last_price || pair.lastPrice);

  if (productType !== "spot" || !base || !target || !Number.isFinite(price) || price <= 0) return null;

  return {
    ...pair,
    last_price: price,
    base,
    target,
    chainId: chain.chainId,
    network: chain.network,
  };
};

const loadPairsForChain = async (chain) => {
  const response = await apiForChain(chain).get("/pairs");
  const pairs = Array.isArray(response.data) ? response.data : response.data?.pairs || [];

  return pairs.map((pair) => normalizePair(pair, chain)).filter(Boolean);
};

const loadPairs = async () => {
  const results = await Promise.all(chains.map(loadPairsForChain));
  return results.flat();
};

const getCachedPairs = async () => {
  const now = Date.now();
  if (pairCache && now - pairCacheAt < PAIR_CACHE_TTL) return pairCache;

  pairCache = await loadPairs();
  pairCacheAt = now;

  return pairCache;
};

const getTradableTokens = async () => {
  const now = Date.now();
  if (tradableTokenCache && now - tradableTokenCacheAt < TOKEN_CACHE_TTL) return tradableTokenCache;

  const [tokens, pairs] = await Promise.all([getTokens(), getCachedPairs()]);
  const tradableKeys = new Set();

  pairs.forEach((pair) => {
    tradableKeys.add(`${pair.chainId}:${pair.base}`);
    tradableKeys.add(`${pair.chainId}:${pair.target}`);
  });

  tradableTokenCache = tokens.filter((token) => tradableKeys.has(`${token.chainId}:${clean(token.ticker)}`));
  tradableTokenCacheAt = now;

  return tradableTokenCache;
};

const tokenBySymbolAndChain = async () => {
  const tokens = await getTradableTokens();

  return tokens.reduce((map, token) => {
    const key = `${token.chainId}:${clean(token.ticker)}`;
    if (!map.has(key)) map.set(key, token);
    return map;
  }, new Map());
};

const getPairs = () =>
  handle(async () => {
    const [pairs, tokens] = await Promise.all([getCachedPairs(), tokenBySymbolAndChain()]);
    const map = {};

    pairs.forEach((pair) => {
      const from = tokens.get(`${pair.chainId}:${pair.base}`);
      const to = tokens.get(`${pair.chainId}:${pair.target}`);
      if (!from || !to) return;

      const fromKey = tokenKey(from);
      const toKey = tokenKey(to);
      map[fromKey] ||= [];
      map[toKey] ||= [];
      if (!map[fromKey].includes(toKey)) map[fromKey].push(toKey);
      if (!map[toKey].includes(fromKey)) map[toKey].push(fromKey);
    });

    if (Object.keys(map).length) return map;

    return {};
  });

const sameChain = (from = {}, to = {}) =>
  Number(from.chainId || from.raw?.chainId) === Number(to.chainId || to.raw?.chainId);

const findSpotPair = async (payload = {}) => {
  const chainId = Number(payload.from?.chainId || payload.from?.raw?.chainId);
  const fromTicker = clean(payload.from?.ticker);
  const toTicker = clean(payload.to?.ticker);
  const pairs = await getCachedPairs();

  return pairs.find(
    (pair) =>
      pair.chainId === chainId &&
      ((pair.base === fromTicker && pair.target === toTicker) ||
        (pair.base === toTicker && pair.target === fromTicker))
  );
};

const stableUsdValue = (currency = {}, amount) => {
  const ticker = clean(currency.ticker);
  if (["usd", "usdc", "usdc.e", "usdt", "dai", "frax", "usde"].includes(ticker)) {
    const value = Number(amount);
    return Number.isFinite(value) ? value.toFixed(2) : "";
  }

  return "";
};

const getQuote = (payload = {}) =>
  handle(async () => {
    if (!sameChain(payload.from, payload.to)) {
      return {
        unavailable: true,
        message: "GMX public API supports same-chain spot pricing only in this integration.",
        estimatedAmount: "",
        amountFrom: String(payload.amount || ""),
        amountTo: "",
        fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
        toUsd: "0.00",
        provider: PROVIDER,
      };
    }

    const pair = await findSpotPair(payload);
    if (!pair || !Number.isFinite(Number(pair.last_price)) || Number(pair.last_price) <= 0) {
      return {
        unavailable: true,
        message: "GMX does not publish a spot ticker for this pair right now.",
        estimatedAmount: "",
        amountFrom: String(payload.amount || ""),
        amountTo: "",
        fromUsd: await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
        toUsd: "0.00",
        provider: PROVIDER,
      };
    }

    const amount = Number(payload.amount);
    const price = Number(pair.last_price);
    const fromTicker = clean(payload.from?.ticker);
    const amountTo = pair.base === fromTicker ? amount * price : amount / price;
    const amountToText = Number.isFinite(amountTo) ? String(amountTo) : "";
    const [fromUsdFallback, toUsdFallback] = await Promise.all([
      cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
      cefiProvider.getUsdAmountForCurrency(payload.to, amountToText),
    ]);
    const usd = reconcileUsd(
      stableUsdValue(payload.from, payload.amount) || fromUsdFallback,
      stableUsdValue(payload.to, amountToText) || toUsdFallback
    );

    return {
      estimatedAmount: amountToText,
      amountFrom: String(payload.amount || ""),
      amountTo: amountToText,
      fromUsd: usd.fromUsd,
      toUsd: usd.toUsd,
      rateId: `${PROVIDER}-${pair.chainId}-${pair.ticker_id || `${pair.base}-${pair.target}`}-${Date.now()}`,
      provider: PROVIDER,
      raw: {
        api: "gmx-public-api",
        quoteType: "indicative-spot-ticker",
        pair,
      },
    };
  });

const getRanges = () =>
  handle(async () => ({
    min: "0",
    max: "",
    provider: PROVIDER,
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

const createSwap = () =>
  handle(async () => {
    throw {
      status: 501,
      message:
        "GMX trading execution requires the GMX SDK and wallet-signed order flow. This integration currently exposes GMX public market data and indicative spot quotes.",
    };
  });

const getExchange = (id) =>
  handle(async () => ({
    id: String(id || ""),
    intentId: String(id || ""),
    provider: PROVIDER,
    type: "defi",
    status: "waiting",
    stale: true,
    statusMessage:
      "GMX execution is not enabled in this backend yet; use GMX public data endpoints for market discovery and indicative spot pricing.",
  }));

const addApproval = () =>
  handle(async () => ({
    accepted: true,
    provider: PROVIDER,
  }));

const getHealth = () =>
  handle(async () => {
    const results = await Promise.all(
      chains.map(async (chain) => {
        try {
          await apiForChain(chain).get("/tokens", { timeout: Math.min(DEFAULT_TIMEOUT_MS, 10000) });
          return { network: chain.network, chainId: chain.chainId, ok: true };
        } catch (err) {
          return {
            network: chain.network,
            chainId: chain.chainId,
            ok: false,
            message: err?.response?.data?.message || err.message,
          };
        }
      })
    );

    return {
      provider: PROVIDER,
      ok: results.some((result) => result.ok),
      networks: results,
    };
  });

module.exports = {
  getHealth,
  getNetworks,
  getTokens: () => handle(getTradableTokens),
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  addApproval,
};
