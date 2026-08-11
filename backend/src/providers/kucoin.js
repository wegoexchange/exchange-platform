const crypto = require("crypto");
const axios = require("axios");
const { attachAxiosLogging } = require("../utils/requestLogger");

const KUCOIN_BASE_URL = process.env.KUCOIN_BASE_URL || "https://api.kucoin.com";
const KUCOIN_FUTURES_BASE_URL =
  process.env.KUCOIN_FUTURES_BASE_URL || "https://api-futures.kucoin.com";
const KUCOIN_BROKER_BASE_URL =
  process.env.KUCOIN_BROKER_BASE_URL || "https://api-broker.kucoin.com";
const KUCOIN_TIMEOUT_MS = Number(process.env.KUCOIN_TIMEOUT_MS || 45000);

const createApiClient = (baseURL) => axios.create({
  baseURL,
  timeout: KUCOIN_TIMEOUT_MS,
  headers: {
    "Content-Type": "application/json",
    accept: "*/*",
  },
});

const api = createApiClient(KUCOIN_BASE_URL);
const futuresApi = createApiClient(KUCOIN_FUTURES_BASE_URL);
const brokerApi = createApiClient(KUCOIN_BROKER_BASE_URL);

attachAxiosLogging(api, "kucoin");
attachAxiosLogging(futuresApi, "kucoin-futures");
attachAxiosLogging(brokerApi, "kucoin-broker");

const trim = (value) => String(value || "").trim();
const upper = (value) => trim(value).toUpperCase();
const lower = (value) => trim(value).toLowerCase();

const KUCOIN_TICKER_ALIASES = {
  usdtrx: "USDT",
  usdttrc20: "USDT",
  usdt20: "USDT",
  usdterc20: "USDT",
  usdtbsc: "USDT",
  usdtbep20: "USDT",
  usdtpolygon: "USDT",
  usdtmatic: "USDT",
  usdtsol: "USDT",
  usdtton: "USDT",
  usdtarb: "USDT",
  usdtarbitrum: "USDT",
  usdtop: "USDT",
  usdtoptimism: "USDT",
  usdtavaxc: "USDT",
  usdt: "USDT",
  usdceth: "USDC",
  usdcerc20: "USDC",
  usdcbsc: "USDC",
  usdcbep20: "USDC",
  usdcpolygon: "USDC",
  usdcmatic: "USDC",
  usdcsui: "USDC",
  usdcsol: "USDC",
  usdcarb: "USDC",
  usdcarbitrum: "USDC",
  usdcop: "USDC",
  usdcoptimism: "USDC",
  usdcavaxc: "USDC",
  usdc: "USDC",
};

const KUCOIN_CHAIN_ALIASES = {
  arb: "arbitrum",
  arbitrumone: "arbitrum",
  avaxc: "avax-c",
  avalanche: "avax-c",
  avalanchecchain: "avax-c",
  algorand: "algo",
  algo: "algo",
  atom: "atom",
  bep20: "bsc",
  binancesmartchain: "bsc",
  bitcoin: "btc",
  bnbsmartchain: "bsc",
  bsc: "bsc",
  btc: "btc",
  cardano: "ada",
  cosmos: "atom",
  dash: "dash",
  doge: "doge",
  dogecoin: "doge",
  dot: "dot",
  erc20: "eth",
  eth: "eth",
  ethereum: "eth",
  litecoin: "ltc",
  ltc: "ltc",
  matic: "polygon",
  near: "near",
  nearprotocol: "near",
  op: "optimism",
  optimism: "optimism",
  polkadot: "dot",
  polygon: "polygon",
  ripple: "xrp",
  sol: "sol",
  solana: "sol",
  stellar: "xlm",
  sui: "sui",
  ton: "ton",
  toncoin: "ton",
  trc20: "trx",
  tron: "trx",
  trx: "trx",
  xdc: "xdc",
  xlm: "xlm",
  xrp: "xrp",
  zcash: "zec",
  zec: "zec",
};

const normalizeKucoinTicker = (currency) => {
  if (currency && typeof currency === "object") {
    const providerTicker = lower(currency.providerTicker);
    const ticker = lower(currency.ticker);

    if (providerTicker && KUCOIN_TICKER_ALIASES[providerTicker]) {
      return KUCOIN_TICKER_ALIASES[providerTicker];
    }

    if (providerTicker) {
      return upper(providerTicker);
    }

    if (ticker && KUCOIN_TICKER_ALIASES[ticker]) {
      return KUCOIN_TICKER_ALIASES[ticker];
    }

    return upper(ticker);
  }

  const value = lower(currency);
  return KUCOIN_TICKER_ALIASES[value] || upper(value);
};

const normalizeKucoinChain = (chain, currency = "") => {
  const value = lower(chain);
  if (!value) return "";

  const compact = value.replace(/[^a-z0-9]/g, "");
  const normalized = KUCOIN_CHAIN_ALIASES[compact] || compact;
  const ticker = lower(normalizeKucoinTicker(currency));

  if (!normalized || (ticker && normalized === ticker)) return "";

  return normalized;
};

const createPairUnavailableError = (base, quote) => {
  const err = new Error(`KuCoin Spot does not support ${base}-${quote}.`);
  err.status = 422;
  err.code = "KUCOIN_PAIR_UNAVAILABLE";
  err.details = { base, quote };
  return err;
};

const isPairUnavailableError = (err) =>
  err?.code === "KUCOIN_PAIR_UNAVAILABLE" || err?.status === 422;

const SPOT_BRIDGE_CURRENCY = "USDT";

const hmacSha256Base64 = (secret, payload) =>
  crypto.createHmac("sha256", secret).update(payload).digest("base64");

const stableJson = (value) => {
  if (value === undefined || value === null) return "";
  if (typeof value === "string") return value;
  return JSON.stringify(value);
};

const encodeQueryValue = (value) =>
  encodeURIComponent(String(value)).replace(/%20/g, "+");

const buildQueryString = (params = {}) => {
  const entries = Object.entries(params).filter(
    ([, value]) => value !== undefined && value !== null && value !== ""
  );

  if (entries.length === 0) return "";

  return entries
    .map(([key, value]) => `${encodeURIComponent(key)}=${encodeQueryValue(value)}`)
    .join("&");
};

const withQuery = (endpoint, params) => {
  const queryString = buildQueryString(params);
  return queryString ? `${endpoint}?${queryString}` : endpoint;
};

const getCredentials = (prefix = "KUCOIN") => {
  const key = trim(process.env[`${prefix}_API_KEY`]);
  const secret = trim(process.env[`${prefix}_API_SECRET`]);
  const passphrase = trim(process.env[`${prefix}_API_PASSPHRASE`]);
  const keyVersion = trim(process.env[`${prefix}_API_KEY_VERSION`] || "2");

  return {
    key,
    secret,
    passphrase,
    keyVersion,
  };
};

const assertCredentials = (credentials) => {
  const missing = [];

  if (!credentials.key) missing.push("API_KEY");
  if (!credentials.secret) missing.push("API_SECRET");
  if (!credentials.passphrase) missing.push("API_PASSPHRASE");

  if (missing.length > 0) {
    const err = new Error(`Missing KuCoin credential(s): ${missing.join(", ")}`);
    err.status = 500;
    throw err;
  }
};

const getSpotBrokerInfo = () => ({
  partner: trim(process.env.KUCOIN_SPOT_PARTNER || process.env.KUCOIN_API_PARTNER),
  brokerKey: trim(
    process.env.KUCOIN_SPOT_BROKER_KEY || process.env.KUCOIN_API_PARTNER_SECRET
  ),
  brokerName: trim(process.env.KUCOIN_SPOT_BROKER_NAME || process.env.KUCOIN_BROKER_NAME),
  verify: trim(process.env.KUCOIN_API_PARTNER_VERIFY || "true").toLowerCase() !== "false",
});

const buildAuthHeaders = ({
  method,
  endpoint,
  body,
  credentials = getCredentials(),
  includeBroker = true,
}) => {
  assertCredentials(credentials);

  const timestamp = String(Date.now());
  const normalizedMethod = upper(method);
  const bodyText = stableJson(body);
  const prehash = `${timestamp}${normalizedMethod}${endpoint}${bodyText}`;
  const headers = {
    "KC-API-KEY": credentials.key,
    "KC-API-SIGN": hmacSha256Base64(credentials.secret, prehash),
    "KC-API-TIMESTAMP": timestamp,
    "KC-API-PASSPHRASE": hmacSha256Base64(credentials.secret, credentials.passphrase),
    "KC-API-KEY-VERSION": credentials.keyVersion,
  };

  if (includeBroker) {
    const broker = getSpotBrokerInfo();
    if (broker.partner && broker.brokerKey && broker.brokerName) {
      const partnerPrehash = `${timestamp}${broker.partner}${credentials.key}`;
      headers["KC-API-PARTNER"] = broker.partner;
      headers["KC-API-PARTNER-SIGN"] = hmacSha256Base64(
        broker.brokerKey,
        partnerPrehash
      );
      headers["KC-BROKER-NAME"] = broker.brokerName;
      if (broker.verify) {
        headers["KC-API-PARTNER-VERIFY"] = "true";
      }
    }
  }

  return headers;
};

const request = async ({
  method = "GET",
  endpoint,
  params,
  body,
  auth = false,
  credentials,
  includeBroker = true,
  client = api,
}) => {
  const normalizedMethod = upper(method);
  const path = normalizedMethod === "GET" || normalizedMethod === "DELETE"
    ? withQuery(endpoint, params)
    : endpoint;
  const data = normalizedMethod === "GET" || normalizedMethod === "DELETE"
    ? undefined
    : body || {};
  const headers = auth
    ? buildAuthHeaders({
        method: normalizedMethod,
        endpoint: path,
        body: data,
        credentials,
        includeBroker,
      })
    : undefined;

  const response = await client.request({
    method: normalizedMethod,
    url: path,
    data,
    headers,
  });

  return response.data;
};

const getServerTime = () =>
  request({
    method: "GET",
    endpoint: "/api/v1/timestamp",
  });

const getAccounts = (params = {}) =>
  request({
    method: "GET",
    endpoint: "/api/v1/accounts",
    params,
    auth: true,
  });

const depositAddressParams = ({ currency, chain, to } = {}) => {
  const normalizedCurrency = normalizeKucoinTicker(currency);
  return {
    currency: normalizedCurrency,
    chain: normalizeKucoinChain(chain, normalizedCurrency) || undefined,
    to: lower(to || process.env.KUCOIN_DEPOSIT_ADDRESS_TO || "trade") || undefined,
  };
};

const chainKey = (value) => lower(value).replace(/[^a-z0-9]/g, "");

const depositAddressItems = (providerResponse) => {
  const data = providerResponse?.data ?? providerResponse;

  if (Array.isArray(data)) return data;
  if (Array.isArray(data?.items)) return data.items;
  if (Array.isArray(data?.data)) return data.data;
  if (data && typeof data === "object") return [data];
  if (typeof data === "string") return [{ address: data }];

  return [];
};

const selectDepositAddress = (providerResponse, { currency, chain } = {}) => {
  const normalizedCurrency = normalizeKucoinTicker(currency);
  const normalizedChain = normalizeKucoinChain(chain, normalizedCurrency);
  const items = depositAddressItems(providerResponse).filter((item) => {
    const address = trim(item.address || item.walletAddress || item.depositAddress);
    const itemCurrency = normalizeKucoinTicker(item.currency || item.coin || item.asset || normalizedCurrency);
    return address && (!normalizedCurrency || itemCurrency === normalizedCurrency);
  });

  if (!items.length) return null;
  if (!normalizedChain) return items[0];

  const expectedChain = chainKey(normalizedChain);
  return (
    items.find((item) =>
      [
        item.chain,
        item.chainId,
        item.chainName,
        item.network,
        item.currencyChain,
      ]
        .map(chainKey)
        .some((candidate) => candidate === expectedChain)
    ) || items[0]
  );
};

const getDepositAddress = ({ currency, chain } = {}) => {
  const params = depositAddressParams({ currency, chain });
  const { to, ...queryParams } = params;

  return request({
    method: "GET",
    endpoint: "/api/v3/deposit-addresses",
    params: queryParams,
    auth: true,
  });
};

const createDepositAddress = ({ currency, chain, to } = {}) => {
  const body = depositAddressParams({ currency, chain, to });

  return request({
    method: "POST",
    endpoint: "/api/v3/deposit-address/create",
    body,
    auth: true,
  });
};

const getOrCreateDepositAddress = async ({ currency, chain, to } = {}) => {
  const lookupResponse = await getDepositAddress({ currency, chain });
  const existing = selectDepositAddress(lookupResponse, { currency, chain });

  if (existing) {
    return {
      code: lookupResponse?.code,
      data: existing,
      existing: true,
      created: false,
      raw: lookupResponse,
    };
  }

  const createResponse = await createDepositAddress({ currency, chain, to });
  const created = selectDepositAddress(createResponse, { currency, chain });

  if (created) {
    return {
      code: createResponse?.code,
      data: created,
      existing: false,
      created: true,
      raw: {
        lookup: lookupResponse,
        create: createResponse,
      },
    };
  }

  const retryResponse = await getDepositAddress({ currency, chain });
  const retry = selectDepositAddress(retryResponse, { currency, chain });

  return {
    code: retryResponse?.code || createResponse?.code,
    data: retry || createResponse?.data || createResponse,
    existing: Boolean(retry),
    created: true,
    raw: {
      lookup: lookupResponse,
      create: createResponse,
      retry: retryResponse,
    },
  };
};

const getDepositHistory = (params = {}) =>
  request({
    method: "GET",
    endpoint: "/api/v1/deposits",
    params,
    auth: true,
  });

const getTicker = (symbol) =>
  request({
    method: "GET",
    endpoint: "/api/v1/market/orderbook/level1",
    params: { symbol: upper(symbol) },
  });

const getSymbol = (symbol) =>
  request({
    method: "GET",
    endpoint: `/api/v2/symbols/${upper(symbol)}`,
  });

const spotTickerPrice = async (symbol) => {
  let ticker;

  try {
    ticker = await getTicker(symbol);
  } catch (cause) {
    const err = new Error(`KuCoin Spot does not support ${upper(symbol)}.`);
    err.status = 422;
    err.code = "KUCOIN_PAIR_UNAVAILABLE";
    err.details = { symbol: upper(symbol), cause: cause.response?.data || cause.message };
    throw err;
  }

  const price = Number(ticker?.data?.price);

  if (!Number.isFinite(price) || price <= 0) {
    const err = new Error(`KuCoin Spot does not support ${upper(symbol)}.`);
    err.status = 422;
    err.code = "KUCOIN_PAIR_UNAVAILABLE";
    err.details = { symbol: upper(symbol) };
    throw err;
  }

  return {
    symbol: upper(symbol),
    price,
    raw: ticker,
  };
};

const estimateSpotQuote = async ({ from, to, amount }) => {
  const base = normalizeKucoinTicker(from);
  const quote = normalizeKucoinTicker(to);
  const amountNumber = Number(amount);

  if (!base || !quote || !Number.isFinite(amountNumber) || amountNumber <= 0) {
    const err = new Error("from, to, and positive amount are required");
    err.status = 400;
    throw err;
  }

  if (base === quote) {
    return {
      symbol: `${base}-${quote}`,
      side: "hold",
      price: "1",
      from: base,
      to: quote,
      amount: String(amount),
      estimatedAmount: String(amount),
      routeKind: "spot-market",
      routedThrough: "",
      route: [],
      raw: { provider: "kucoin", reason: "same_currency" },
    };
  }

  if (quote === SPOT_BRIDGE_CURRENCY) {
    const sell = await spotTickerPrice(`${base}-${SPOT_BRIDGE_CURRENCY}`);
    const estimatedUsdt = amountNumber * sell.price;

    return {
      symbol: sell.symbol,
      side: "sell",
      price: String(sell.price),
      from: base,
      to: quote,
      amount: String(amount),
      estimatedAmount: String(estimatedUsdt),
      routeKind: "spot-market",
      routedThrough: SPOT_BRIDGE_CURRENCY,
      route: [
        {
          symbol: sell.symbol,
          side: "sell",
          inputCurrency: base,
          outputCurrency: SPOT_BRIDGE_CURRENCY,
          estimatedInput: String(amount),
          estimatedOutput: String(estimatedUsdt),
          price: String(sell.price),
        },
      ],
      raw: {
        provider: "kucoin",
        tickers: { sell: sell.raw },
      },
    };
  }

  if (base === SPOT_BRIDGE_CURRENCY) {
    const buy = await spotTickerPrice(`${quote}-${SPOT_BRIDGE_CURRENCY}`);
    const estimatedQuote = amountNumber / buy.price;

    return {
      symbol: buy.symbol,
      side: "buy",
      price: String(buy.price),
      from: base,
      to: quote,
      amount: String(amount),
      estimatedAmount: String(estimatedQuote),
      routeKind: "spot-market",
      routedThrough: SPOT_BRIDGE_CURRENCY,
      route: [
        {
          symbol: buy.symbol,
          side: "buy",
          inputCurrency: SPOT_BRIDGE_CURRENCY,
          outputCurrency: quote,
          estimatedInput: String(amount),
          estimatedOutput: String(estimatedQuote),
          price: String(buy.price),
        },
      ],
      raw: {
        provider: "kucoin",
        tickers: { buy: buy.raw },
      },
    };
  }

  const [sell, buy] = await Promise.all([
    spotTickerPrice(`${base}-${SPOT_BRIDGE_CURRENCY}`),
    spotTickerPrice(`${quote}-${SPOT_BRIDGE_CURRENCY}`),
  ]);
  const estimatedUsdt = amountNumber * sell.price;
  const estimatedQuote = estimatedUsdt / buy.price;

  return {
    symbol: `${sell.symbol}>${buy.symbol}`,
    side: "sell-buy",
    price: String(estimatedQuote / amountNumber),
    from: base,
    to: quote,
    amount: String(amount),
    estimatedAmount: String(estimatedQuote),
    intermediateAmount: String(estimatedUsdt),
    intermediateCurrency: SPOT_BRIDGE_CURRENCY,
    routeKind: "spot-market",
    routedThrough: SPOT_BRIDGE_CURRENCY,
    route: [
      {
        symbol: sell.symbol,
        side: "sell",
        inputCurrency: base,
        outputCurrency: SPOT_BRIDGE_CURRENCY,
        estimatedInput: String(amount),
        estimatedOutput: String(estimatedUsdt),
        price: String(sell.price),
      },
      {
        symbol: buy.symbol,
        side: "buy",
        inputCurrency: SPOT_BRIDGE_CURRENCY,
        outputCurrency: quote,
        estimatedInput: String(estimatedUsdt),
        estimatedOutput: String(estimatedQuote),
        price: String(buy.price),
      },
    ],
    raw: {
      provider: "kucoin",
      tickers: {
        sell: sell.raw,
        buy: buy.raw,
      },
    },
  };
};

const getUsdValue = async (currency, amount) => {
  const ticker = upper(currency);
  const amountNumber = Number(amount);

  if (!ticker || !Number.isFinite(amountNumber) || amountNumber <= 0) {
    return "0.00";
  }

  if (ticker === "USDT" || ticker === "USDC" || ticker === "USD") {
    return amountNumber.toFixed(2);
  }

  for (const stable of ["USDT", "USDC"]) {
    try {
      const direct = await getTicker(`${ticker}-${stable}`);
      const price = Number(direct?.data?.price);
      if (Number.isFinite(price) && price > 0) {
        return (amountNumber * price).toFixed(2);
      }
    } catch {
      // Try inverse pair below.
    }

    try {
      const inverse = await getTicker(`${stable}-${ticker}`);
      const price = Number(inverse?.data?.price);
      if (Number.isFinite(price) && price > 0) {
        return (amountNumber / price).toFixed(2);
      }
    } catch {
      // Keep USD display best-effort.
    }
  }

  return "0.00";
};

const buildUnavailableEstimate = async ({ payload, fromTicker, toTicker, message }) => {
  const fromUsd = await getUsdValue(fromTicker, payload.amount).catch(() => "0.00");

  return {
    provider: "kucoin",
    routedProvider: "kucoin",
    unavailable: true,
    blockPair: true,
    message,
    estimatedAmount: "",
    amountFrom: String(payload.amount || ""),
    amountTo: "",
    fromUsd,
    toUsd: "0.00",
    min: "",
    max: "",
    raw: {
      provider: "kucoin",
      reason: "pair_unavailable",
      from: fromTicker,
      to: toTicker,
    },
  };
};

const getEstimate = async (payload = {}) => {
  const fromTicker = normalizeKucoinTicker(payload.from);
  const toTicker = normalizeKucoinTicker(payload.to);
  let quote;

  try {
    quote = await estimateSpotQuote({
      from: fromTicker,
      to: toTicker,
      amount: payload.amount,
    });
  } catch (err) {
    if (!isPairUnavailableError(err)) {
      throw err;
    }

    return buildUnavailableEstimate({
      payload,
      fromTicker,
      toTicker,
      message: err.message || `KuCoin Spot does not support ${fromTicker}-${toTicker}.`,
    });
  }

  const [fromUsd, toUsd] = await Promise.all([
    getUsdValue(fromTicker, payload.amount),
    getUsdValue(toTicker, quote.estimatedAmount),
  ]);

  return {
    provider: "kucoin",
    routedProvider: "kucoin",
    estimatedAmount: quote.estimatedAmount,
    amountFrom: String(payload.amount),
    amountTo: quote.estimatedAmount,
    fromUsd,
    toUsd,
    min: "",
    max: "",
    raw: {
      provider: "kucoin",
      quote,
    },
  };
};

const buildSpotOrderBody = ({
  symbol,
  side,
  type = "market",
  size,
  funds,
  price,
  clientOid,
  tradeType = "TRADE",
}) => {
  const normalizedType = trim(type).toLowerCase() || "market";
  const body = {
    clientOid: clientOid || crypto.randomUUID(),
    symbol: upper(symbol),
    side: trim(side).toLowerCase(),
    type: normalizedType,
    tradeType,
  };

  if (!body.symbol || !["buy", "sell"].includes(body.side)) {
    const err = new Error("symbol and side=buy|sell are required");
    err.status = 400;
    throw err;
  }

  if (normalizedType === "limit") {
    if (!price || !size) {
      const err = new Error("limit orders require price and size");
      err.status = 400;
      throw err;
    }
    body.price = String(price);
    body.size = String(size);
    return body;
  }

  if (normalizedType !== "market") {
    const err = new Error("Only market and limit spot orders are supported");
    err.status = 400;
    throw err;
  }

  if (body.side === "buy") {
    if (!funds && !size) {
      const err = new Error("market buy requires funds or size");
      err.status = 400;
      throw err;
    }
    if (funds) body.funds = String(funds);
    if (size) body.size = String(size);
    return body;
  }

  if (!size) {
    const err = new Error("market sell requires size");
    err.status = 400;
    throw err;
  }
  body.size = String(size);

  return body;
};

const testSpotOrder = async (orderInput = {}) => {
  const dryRun = orderInput.dryRun !== false;
  const body = buildSpotOrderBody(orderInput);

  if (dryRun) {
    return {
      success: true,
      dryRun: true,
      endpoint: "POST /api/v1/orders/test",
      order: body,
      message: "Dry-run only. No request was sent to KuCoin.",
    };
  }

  return request({
    method: "POST",
    endpoint: "/api/v1/orders/test",
    body,
    auth: true,
  });
};

const placeSpotOrder = async (orderInput = {}) => {
  const body = buildSpotOrderBody(orderInput);

  if (process.env.KUCOIN_ENABLE_LIVE_SPOT_ORDERS !== "true") {
    const err = new Error(
      "Live KuCoin spot orders are disabled. Set KUCOIN_ENABLE_LIVE_SPOT_ORDERS=true to enable."
    );
    err.status = 403;
    err.payload = { dryRun: true, order: body };
    throw err;
  }

  return request({
    method: "POST",
    endpoint: "/api/v1/orders",
    body,
    auth: true,
  });
};

const getOrder = ({ orderId, clientOid } = {}) => {
  if (orderId) {
    return request({
      method: "GET",
      endpoint: `/api/v1/orders/${trim(orderId)}`,
      auth: true,
    });
  }

  if (clientOid) {
    return request({
      method: "GET",
      endpoint: `/api/v1/order/client-order/${trim(clientOid)}`,
      auth: true,
    });
  }

  const err = new Error("orderId or clientOid is required");
  err.status = 400;
  throw err;
};

const transfer = async (payload = {}) => {
  if (process.env.KUCOIN_ENABLE_TRANSFERS !== "true") {
    const err = new Error(
      "KuCoin transfers are disabled. Set KUCOIN_ENABLE_TRANSFERS=true after account mapping is verified."
    );
    err.status = 403;
    throw err;
  }

  return request({
    method: "POST",
    endpoint: "/api/v2/accounts/inner-transfer",
    body: {
      clientOid: payload.clientOid || crypto.randomUUID(),
      ...payload,
    },
    auth: true,
  });
};

const withdraw = async (payload = {}) => {
  if (process.env.KUCOIN_ENABLE_WITHDRAWALS !== "true") {
    const err = new Error(
      "KuCoin withdrawals are disabled. Set KUCOIN_ENABLE_WITHDRAWALS=true only after risk controls are ready."
    );
    err.status = 403;
    throw err;
  }

  return request({
    method: "POST",
    endpoint: "/api/v1/withdrawals",
    body: payload,
    auth: true,
  });
};

const getWithdrawalHistory = (params = {}) =>
  request({
    method: "GET",
    endpoint: "/api/v1/withdrawals",
    params,
    auth: true,
  });

const createSubAccount = async (payload = {}) =>
  request({
    method: "POST",
    endpoint: "/api/v1/broker/nd/account",
    body: payload,
    auth: true,
    client: brokerApi,
  });

const createSubAccountApiKey = async (payload = {}) =>
  request({
    method: "POST",
    endpoint: "/api/v1/sub/api-key",
    body: payload,
    auth: true,
  });

const placeFuturesOrder = async (payload = {}) => {
  if (process.env.KUCOIN_ENABLE_FUTURES_ORDERS !== "true") {
    const err = new Error(
      "Live KuCoin futures orders are disabled. Set KUCOIN_ENABLE_FUTURES_ORDERS=true to enable."
    );
    err.status = 403;
    throw err;
  }

  return request({
    method: "POST",
    endpoint: "/api/v1/orders",
    body: payload,
    auth: true,
    client: futuresApi,
    includeBroker: false,
  });
};

const brokerRequest = async ({ method = "GET", endpoint, params, body } = {}) => {
  const normalizedEndpoint = trim(endpoint);

  if (!normalizedEndpoint.startsWith("/api/")) {
    const err = new Error("Broker endpoint must start with /api/");
    err.status = 400;
    throw err;
  }

  return request({
    method,
    endpoint: normalizedEndpoint,
    params,
    body,
    auth: true,
    client: brokerApi,
  });
};

module.exports = {
  buildAuthHeaders,
  brokerRequest,
  createDepositAddress,
  createSubAccount,
  createSubAccountApiKey,
  estimateSpotQuote,
  getAccounts,
  getCredentials,
  getDepositAddress,
  getDepositHistory,
  getEstimate,
  getOrCreateDepositAddress,
  getOrder,
  getServerTime,
  getSymbol,
  getTicker,
  getWithdrawalHistory,
  normalizeKucoinChain,
  normalizeKucoinTicker,
  placeFuturesOrder,
  placeSpotOrder,
  request,
  testSpotOrder,
  transfer,
  withdraw,
};
