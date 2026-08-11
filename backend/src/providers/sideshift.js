const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const cefiProvider = require("./changelly");
const { attachAxiosLogging } = require("../utils/requestLogger");
const {
  clean,
  cleanUpper,
  reconcileUsd,
  toProviderError,
  tokenKey,
} = require("./aggregatorUtils");

const SIDESHIFT_API_BASE = (process.env.SIDESHIFT_API_BASE || "https://sideshift.ai/api/v2").replace(/\/$/, "");
const SIDESHIFT_SECRET = process.env.SIDESHIFT_SECRET || "bc3d668f841b4a7ca0418c3241d13f3b";
const SIDESHIFT_AFFILIATE_ID = process.env.SIDESHIFT_AFFILIATE_ID || process.env.AFFILIATE_ID || "mkxorwO0p";
const SIDESHIFT_COMMISSION_RATE = process.env.SIDESHIFT_COMMISSION_RATE || "";
const SIDESHIFT_TIMEOUT_MS = Number(process.env.SIDESHIFT_TIMEOUT_MS || 45000);
const SIDESHIFT_USER_IP = process.env.SIDESHIFT_USER_IP || "192.0.2.1";
const SIDESHIFT_USE_CLIENT_IP = clean(process.env.SIDESHIFT_USE_CLIENT_IP || "false") === "true";

const api = axios.create({
  baseURL: SIDESHIFT_API_BASE,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
  timeout: SIDESHIFT_TIMEOUT_MS,
});
attachAxiosLogging(api, "sideshift");

axiosRetry(api, {
  retries: 2,
  retryDelay: axiosRetry.exponentialDelay,
});

let tokenCache = null;
let tokenCacheAt = 0;
let pairCache = null;
let pairCacheAt = 0;
const TOKEN_CACHE_TTL = 10 * 60 * 1000;
const PAIR_CACHE_TTL = 3 * 60 * 1000;
const orderCache = new Map();
const ORDER_CACHE_TTL = 24 * 60 * 60 * 1000;

const ensureCredentials = () => {
  if (!SIDESHIFT_SECRET || !SIDESHIFT_AFFILIATE_ID) {
    throw {
      status: 500,
      message: "SIDESHIFT_SECRET and SIDESHIFT_AFFILIATE_ID are required for SideShift.",
    };
  }
};

const sideShiftErrorMessage = (err) => {
  const body = err?.response?.data || err?.details || {};
  const message = body?.error?.message || body?.message || err?.message || "";
  const code = body?.error?.code || body?.code || "";

  if (code === "SESSION_REQUIRED" || err?.response?.status === 401) {
    return "SideShift authorization failed. Check SIDESHIFT_SECRET and SIDESHIFT_AFFILIATE_ID.";
  }

  if (code === "ACCESS_DENIED" || err?.response?.status === 403) {
    return "SideShift denied this request. Verify account permissions and the configured x-user-ip placeholder.";
  }

  if (code === "QUOTE_UNAVAILABLE") {
    return message || "SideShift cannot quote this amount for the selected pair.";
  }

  return message || "SideShift API error";
};

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("SideShift Error:", err?.response?.data || err.details || err.message);
    throw {
      ...toProviderError("SideShift", err),
      message: sideShiftErrorMessage(err),
    };
  }
};

const authHeaders = (payload = {}) => {
  ensureCredentials();

  const clientIp = payload.userIp || payload.clientIp || payload.sourceIp || payload.ip || "";
  const userIp = SIDESHIFT_USE_CLIENT_IP ? clientIp || SIDESHIFT_USER_IP : SIDESHIFT_USER_IP;

  return {
    "x-sideshift-secret": SIDESHIFT_SECRET,
    "x-user-ip": userIp,
  };
};

const request = async ({ method = "get", path, data, params, payload }) => {
  const response = await api.request({
    method,
    url: path,
    data,
    params,
    headers: path === "/coins" ? undefined : authHeaders(payload),
  });

  return response.data;
};

const isOffline = (value, network) => {
  if (value === true) return true;
  if (!Array.isArray(value)) return false;
  return value.map(clean).includes(clean(network));
};

const matchesNetworkFlag = (value, network) => {
  if (value === true) return true;
  if (!Array.isArray(value)) return false;
  return value.map(clean).includes(clean(network));
};

const pairQueryId = (token = {}) => {
  const coin = clean(token.raw?.coin || token.ticker);
  const network = clean(token.raw?.network || token.network);
  return coin && network ? `${coin}-${network}` : coin;
};

const normalizeToken = (coin = {}, network) => {
  const details = coin.tokenDetails?.[network] || {};
  const ticker = clean(coin.coin);
  const normalizedNetwork = clean(network);
  const contractAddress = String(details.contractAddress || "").trim();
  const depositOffline = isOffline(coin.depositOffline, network);
  const settleOffline = isOffline(coin.settleOffline, network);
  const fixedOnly = matchesNetworkFlag(coin.fixedOnly, network);
  const variableOnly = matchesNetworkFlag(coin.variableOnly, network);

  return {
    ticker,
    network: normalizedNetwork,
    providerTicker: contractAddress || ticker,
    name: coin.name || cleanUpper(ticker),
    image: "",
    enabled: !depositOffline || !settleOffline,
    isFiat: false,
    isAvailableFixed: !variableOnly,
    isAvailableFloat: !fixedOnly,
    mode: "defi",
    contractAddress,
    decimals: Number(details.decimals || 18),
    provider: "sideshift",
    raw: {
      ...coin,
      coin: cleanUpper(coin.coin),
      network: normalizedNetwork,
      depositOffline,
      settleOffline,
      pairId: `${ticker}-${normalizedNetwork}`,
    },
  };
};

const loadTokens = async () => {
  const now = Date.now();
  if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) return tokenCache;

  const coins = await request({ path: "/coins" });
  const tokens = [];

  for (const coin of Array.isArray(coins) ? coins : []) {
    for (const network of coin.networks || []) {
      tokens.push(normalizeToken(coin, network));
    }
  }

  tokenCache = tokens.filter((token) => token.ticker && token.network);
  tokenCacheAt = now;
  return tokenCache;
};

const getTokens = () => handle(loadTokens);

const chunk = (items, size) => {
  const chunks = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
};

const loadPairs = async () => {
  const now = Date.now();
  if (pairCache && now - pairCacheAt < PAIR_CACHE_TTL) return pairCache;

  const tokens = await loadTokens();
  const tokenByPair = new Map(tokens.map((token) => [pairQueryId(token), token]));
  const pairIds = Array.from(tokenByPair.keys()).filter(Boolean);
  const pairMap = {};

  for (const ids of chunk(pairIds, Number(process.env.SIDESHIFT_PAIR_CHUNK_SIZE || 40))) {
    const pairs = await request({
      path: "/pairs",
      params: {
        pairs: ids.join(","),
        affiliateId: SIDESHIFT_AFFILIATE_ID,
        ...(SIDESHIFT_COMMISSION_RATE ? { commissionRate: SIDESHIFT_COMMISSION_RATE } : {}),
      },
      payload: {},
    });

    for (const pair of Array.isArray(pairs) ? pairs : []) {
      const from = tokenByPair.get(`${clean(pair.depositCoin)}-${clean(pair.depositNetwork)}`);
      const to = tokenByPair.get(`${clean(pair.settleCoin)}-${clean(pair.settleNetwork)}`);
      if (!from || !to) continue;

      const fromKey = tokenKey(from);
      const toKey = tokenKey(to);
      pairMap[fromKey] ||= [];
      if (!pairMap[fromKey].includes(toKey)) pairMap[fromKey].push(toKey);
    }
  }

  pairCache = pairMap;
  pairCacheAt = now;
  return pairCache;
};

const getPairs = () => handle(loadPairs);

const sideCoin = (token = {}) => cleanUpper(token.raw?.coin || token.ticker);
const sideNetwork = (token = {}) => clean(token.raw?.network || token.network);

const quotePayload = (payload = {}) => ({
  depositCoin: sideCoin(payload.from),
  depositNetwork: sideNetwork(payload.from),
  settleCoin: sideCoin(payload.to),
  settleNetwork: sideNetwork(payload.to),
  depositAmount: String(payload.amount || ""),
  settleAmount: null,
  affiliateId: SIDESHIFT_AFFILIATE_ID,
  ...(SIDESHIFT_COMMISSION_RATE ? { commissionRate: SIDESHIFT_COMMISSION_RATE } : {}),
});

const normalizeQuote = async (quote = {}, payload = {}) => {
  const amountTo = String(quote.settleAmount || quote.amountTo || "0");
  const estimatedAmount = Number(amountTo);
  const averageShiftSeconds = quote.averageShiftSeconds || quote.avgShiftSeconds || quote.average_shift_seconds || "";
  const [fromUsd, toUsd] = await Promise.all([
    cefiProvider.getUsdAmountForCurrency(payload.from, quote.depositAmount || payload.amount),
    cefiProvider.getUsdAmountForCurrency(payload.to, amountTo),
  ]);
  const usd = reconcileUsd(fromUsd, toUsd);

  return {
    estimatedAmount: Number.isFinite(estimatedAmount) ? String(estimatedAmount) : amountTo,
    amountFrom: String(quote.depositAmount || payload.amount || ""),
    amountTo,
    fromUsd: usd.fromUsd,
    toUsd: usd.toUsd,
    rateId: quote.id || "",
    provider: "sideshift",
    validUntil: quote.expiresAt || "",
    averageShiftSeconds,
    estimatedSeconds: averageShiftSeconds,
    min: quote.depositRangeMin || undefined,
    max: quote.depositRangeMax || undefined,
    raw: quote,
  };
};

const getQuote = (payload = {}) =>
  handle(async () => {
    const quote = await request({
      method: "post",
      path: "/quotes",
      data: quotePayload(payload),
      payload,
    });

    return normalizeQuote(quote, payload);
  });

const getRanges = (payload = {}) =>
  handle(async () => {
    const pairs = await request({
      path: "/pairs",
      params: {
        pairs: pairQueryId(payload.from),
        affiliateId: SIDESHIFT_AFFILIATE_ID,
        ...(SIDESHIFT_COMMISSION_RATE ? { commissionRate: SIDESHIFT_COMMISSION_RATE } : {}),
      },
      payload,
    });
    const match = (Array.isArray(pairs) ? pairs : []).find(
      (pair) =>
        clean(pair.depositCoin) === clean(sideCoin(payload.from)) &&
        clean(pair.depositNetwork) === sideNetwork(payload.from) &&
        clean(pair.settleCoin) === clean(sideCoin(payload.to)) &&
        clean(pair.settleNetwork) === sideNetwork(payload.to)
    );

    return {
      min: match?.min || "0",
      max: match?.max || "",
      provider: "sideshift",
      raw: match || {},
    };
  });

const normalizeStatus = (status) => {
  const value = clean(status);
  if (["settled", "finished", "completed", "complete"].includes(value)) return "finished";
  if (["refund", "refunded"].includes(value)) return "refunded";
  if (["expired"].includes(value)) return "expired";
  if (["failed", "cancelled", "canceled"].includes(value)) return "failed";
  if (["pending", "received", "multiple"].includes(value)) return "confirming";
  return value || "waiting";
};

const normalizeShift = (shift = {}, payload = {}) => {
  const id = String(shift.id || payload.id || payload.intentId || "");
  const quote = payload.quote?.raw || payload.quote || {};
  const averageShiftSeconds =
    shift.averageShiftSeconds ||
    shift.avgShiftSeconds ||
    shift.average_shift_seconds ||
    quote.averageShiftSeconds ||
    quote.avgShiftSeconds ||
    quote.average_shift_seconds ||
    payload.averageShiftSeconds ||
    payload.estimatedSeconds ||
    "";

  return {
    id,
    intentId: id,
    provider: "sideshift",
    type: "defi",
    status: normalizeStatus(shift.status),
    amountFrom: String(shift.depositAmount || payload.amount || payload.amountFrom || ""),
    amountTo: String(shift.settleAmount || payload.amountTo || ""),
    tickerFrom: clean(shift.depositCoin || payload.from?.ticker || payload.tickerFrom),
    providerTickerFrom: sideCoin(payload.from),
    networkFrom: clean(shift.depositNetwork || payload.from?.network || payload.networkFrom),
    tickerTo: clean(shift.settleCoin || payload.to?.ticker || payload.tickerTo),
    providerTickerTo: sideCoin(payload.to),
    networkTo: clean(shift.settleNetwork || payload.to?.network || payload.networkTo),
    addressFrom: shift.depositAddress || payload.addressFrom || "",
    addressTo: shift.settleAddress || payload.toAddress || payload.address || payload.walletAddress || "",
    refundAddress: shift.refundAddress || payload.refundAddress || "",
    extraIdFrom: shift.depositMemo || "",
    extraIdTo: shift.settleMemo || payload.settleMemo || "",
    hashIn: shift.depositHash || payload.hashIn || "",
    hashOut: shift.settleHash || payload.hashOut || "",
    validUntil: shift.expiresAt || payload.validUntil || "",
    averageShiftSeconds,
    estimatedSeconds: averageShiftSeconds,
    createdAt: shift.createdAt || payload.createdAt || "",
    completedAt: shift.updatedAt || payload.completedAt || "",
    approvalType: "deposit",
    quote,
    statusMessage: shift.issue || "",
    raw: shift,
  };
};

const pruneOrderCache = () => {
  const now = Date.now();
  for (const [id, entry] of orderCache.entries()) {
    if (now - entry.cachedAt > ORDER_CACHE_TTL) orderCache.delete(id);
  }
};

const cacheOrder = (order) => {
  if (!order?.id) return order;
  pruneOrderCache();
  orderCache.set(String(order.id), { cachedAt: Date.now(), order });
  if (order.intentId) orderCache.set(String(order.intentId), { cachedAt: Date.now(), order });
  return order;
};

const cachedOrder = (id) => {
  pruneOrderCache();
  return orderCache.get(String(id || ""))?.order || null;
};

const createSwap = (payload = {}) =>
  handle(async () => {
    const quote = payload.quote?.raw || payload.quote || {};
    const quoteId = quote.id || payload.quoteId || payload.rateId;
    const settleAddress = payload.toAddress || payload.address || payload.walletAddress || payload.addressTo;

    if (!quoteId) {
      throw {
        status: 400,
        message: "A fresh SideShift quote is required before creating a fixed shift.",
      };
    }

    if (!settleAddress) {
      throw {
        status: 400,
        message: "Recipient wallet address is required for SideShift.",
      };
    }

    const shift = await request({
      method: "post",
      path: "/shifts/fixed",
      data: {
        settleAddress,
        affiliateId: SIDESHIFT_AFFILIATE_ID,
        quoteId,
        ...(payload.settleMemo ? { settleMemo: payload.settleMemo } : {}),
        ...(payload.refundAddress ? { refundAddress: payload.refundAddress } : {}),
        ...(payload.refundMemo ? { refundMemo: payload.refundMemo } : {}),
        ...(payload.externalId ? { externalId: payload.externalId } : {}),
      },
      payload,
    });

    return cacheOrder(normalizeShift(shift, { ...payload, quote }));
  });

const getExchange = (id, payload = {}) =>
  handle(async () => {
    const cached = cachedOrder(id);

    try {
      const shift = await request({
        path: `/shifts/${encodeURIComponent(id)}`,
        payload,
      });

      return cacheOrder(normalizeShift(shift, { ...cached, ...payload, id }));
    } catch (err) {
      if (cached) {
        return {
          ...cached,
          stale: true,
          statusMessage: sideShiftErrorMessage(err),
        };
      }

      throw err;
    }
  });

const addApproval = (payload = {}) =>
  handle(async () => {
    const id = String(payload.intentId || payload.intent_id || payload.id || "");
    const hash = String(payload.signedData || payload.signed_data || payload.txHash || payload.hashIn || "");
    const cached = cachedOrder(id);

    if (cached) {
      return cacheOrder({
        ...cached,
        hashIn: hash || cached.hashIn,
        status: clean(payload.status) || "confirming",
      });
    }

    return {
      id,
      intentId: id,
      provider: "sideshift",
      accepted: true,
      hashIn: hash,
      status: "confirming",
    };
  });

const getHealth = () =>
  handle(async () => ({
    provider: "sideshift",
    ok: true,
    configured: Boolean(SIDESHIFT_SECRET && SIDESHIFT_AFFILIATE_ID),
  }));

module.exports = {
  getHealth,
  getTokens,
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  addApproval,
};
