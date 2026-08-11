const crypto = require("crypto");
const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const { attachAxiosLogging } = require("../utils/requestLogger");

const CHANGELLY_API_BASE =
  process.env.CHANGELLY_CEFI_API_BASE || "https://api.changelly.com/v2";
const CHANGELLY_TIMEOUT_MS = Number(process.env.CHANGELLY_CEFI_TIMEOUT_MS || 45000);

const api = axios.create({
  baseURL: CHANGELLY_API_BASE,
  headers: {
    "Content-Type": "application/json",
  },
  timeout: CHANGELLY_TIMEOUT_MS,
});
attachAxiosLogging(api, "changelly-cefi");

const RETRYABLE_METHODS = new Set([
  "getCurrencies",
  "getCurrenciesFull",
  "getPairs",
  "getExchangeAmount",
  "getFixRateForAmount",
  "getPairsParams",
  "getMinAmount",
  "validateAddress",
  "getTransactions",
  "getStatus",
]);

const getJsonRpcMethod = (config = {}) => {
  try {
    const body =
      typeof config.data === "string" ? JSON.parse(config.data) : config.data;
    return body?.method;
  } catch {
    return "";
  }
};

axiosRetry(api, {
  retries: 3,
  retryDelay: axiosRetry.exponentialDelay,
  retryCondition: (error) => {
    const method = getJsonRpcMethod(error.config);
    const status = error.response?.status;

    return (
      RETRYABLE_METHODS.has(method) &&
      (error.code === "ECONNABORTED" ||
        error.code === "ETIMEDOUT" ||
        !error.response ||
        (status >= 500 && status < 600) ||
        status === 429)
    );
  },
});

let currencyCache = null;
let currencyCacheAt = 0;
const pairCache = new Map();
const CURRENCY_CACHE_TTL = 5 * 60 * 1000;
const PAIR_CACHE_TTL = 2 * 60 * 1000;
const USD_CACHE_TTL = 60 * 1000;
const usdCache = new Map();
const usdPriceCache = new Map();
const COINGECKO_SIMPLE_PRICE_URL =
  process.env.COINGECKO_SIMPLE_PRICE_URL || "https://api.coingecko.com/api/v3/simple/price";
const COINGECKO_IDS = {
  aave: "aave",
  ada: "cardano",
  atom: "cosmos",
  avax: "avalanche-2",
  bch: "bitcoin-cash",
  bnb: "binancecoin",
  btc: "bitcoin",
  celo: "celo",
  comp: "compound-governance-token",
  crv: "curve-dao-token",
  dai: "dai",
  doge: "dogecoin",
  dot: "polkadot",
  eth: "ethereum",
  link: "chainlink",
  ltc: "litecoin",
  matic: "matic-network",
  pol: "polygon-ecosystem-token",
  sol: "solana",
  sui: "sui",
  ton: "the-open-network",
  trx: "tron",
  uni: "uniswap",
  usdc: "usd-coin",
  usdt: "tether",
  xlm: "stellar",
  xrp: "ripple",
};

const clean = (value) => String(value || "").trim().toLowerCase();
const cleanAmount = (value) => String(value ?? "").trim();

const toDecimal = (value) => {
  const text = cleanAmount(value);

  if (!/^\d+(\.\d+)?$/.test(text)) {
    return null;
  }

  const [whole = "0", fraction = ""] = text.split(".");

  return {
    units:
      BigInt(whole || "0") * 10n ** BigInt(fraction.length) +
      BigInt(fraction || "0"),
    decimals: fraction.length,
  };
};

const formatDecimal = (units, decimals) => {
  if (units <= 0n) return "0";

  const scale = 10n ** BigInt(decimals);
  const whole = units / scale;
  const fraction = (units % scale)
    .toString()
    .padStart(decimals, "0")
    .replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole.toString();
};

const subtract = (left, right) => {
  const leftDecimal = toDecimal(left || "0");
  const rightDecimal = toDecimal(right || "0");

  if (!leftDecimal || !rightDecimal) {
    const difference = Number(left || 0) - Number(right || 0);
    return Number.isFinite(difference) && difference > 0
      ? String(difference)
      : "0";
  }

  const decimals = Math.max(leftDecimal.decimals, rightDecimal.decimals);
  const leftUnits =
    leftDecimal.units * 10n ** BigInt(decimals - leftDecimal.decimals);
  const rightUnits =
    rightDecimal.units * 10n ** BigInt(decimals - rightDecimal.decimals);

  return formatDecimal(leftUnits - rightUnits, decimals);
};

const multiply = (left, right) => {
  const leftDecimal = toDecimal(left || "0");
  const rightDecimal = toDecimal(right || "0");

  if (!leftDecimal || !rightDecimal) {
    const product = Number(left || 0) * Number(right || 0);
    return Number.isFinite(product) && product > 0 ? String(product) : "0";
  }

  return formatDecimal(
    leftDecimal.units * rightDecimal.units,
    leftDecimal.decimals + rightDecimal.decimals
  );
};

const providerTicker = (currency) =>
  clean(currency?.providerTicker || currency?.changellyTicker || currency?.ticker);

const pricingTicker = (currency) => {
  const ticker = clean(currency?.ticker);
  const provider = providerTicker(currency);

  if ((currency?.mode === "defi" || provider.startsWith("0x")) && ticker) {
    return ticker;
  }

  return provider;
};

const currencyKey = (currency) =>
  `${clean(currency?.ticker)}:${clean(currency?.network || currency?.ticker)}`;

const isUsdStable = (currency) => {
  const ticker = clean(currency?.ticker || currency?.providerTicker || currency);
  const name = clean(currency?.name || currency?.fullName || currency?.fullname);

  return (
    ticker.startsWith("usdt") ||
    ticker.startsWith("usdc") ||
    ticker.startsWith("busd") ||
    ticker.startsWith("dai") ||
    ticker === "tusd" ||
    ticker === "usdp" ||
    ticker === "usdton" ||
    name.includes("tether") ||
    name.includes("usd coin")
  );
};

const formatUsd = (value) => {
  const number = Number(value);

  if (!Number.isFinite(number) || number <= 0) return "0.00";
  if (number < 0.01) return "<0.01";

  return number.toLocaleString("en-US", {
    minimumFractionDigits: 2,
    maximumFractionDigits: number >= 1 ? 2 : 6,
  });
};

const inferCoinTicker = (currency) => {
  const explicitCoin = clean(currency.coin);
  if (explicitCoin) return explicitCoin;

  const ticker = clean(currency.ticker);
  const network = clean(
    currency.network ||
      currency.protocol ||
      currency.blockchain
  );
  const name = clean(currency.fullName || currency.fullname || currency.name);

  if (name.includes("tether") || ticker === "usdton") return "usdt";
  if (name.includes("usd coin")) return "usdc";

  const commonBases = [
    "usdt",
    "usdc",
    "busd",
    "dai",
    "eth",
    "btc",
    "bnb",
    "matic",
    "avax",
    "sol",
  ];
  const matchedBase = commonBases.find((base) => ticker.startsWith(base));
  if (matchedBase) return matchedBase;

  if (network && ticker.endsWith(network) && ticker.length > network.length) {
    return ticker.slice(0, -network.length);
  }

  return ticker;
};

const getPrivateKey = () => {
  const key = process.env.CHANGELLY_CEFI_PRIVATE_KEY;

  if (!key) {
    throw {
      status: 500,
      message: "Missing CHANGELLY_CEFI_PRIVATE_KEY",
    };
  }

  return crypto.createPrivateKey({
    key: Buffer.from(key.replace(/^"|"$/g, ""), "hex"),
    format: "der",
    type: "pkcs8",
  });
};

const getApiKey = () => {
  if (process.env.CHANGELLY_CEFI_API) {
    return process.env.CHANGELLY_CEFI_API.replace(/^"|"$/g, "");
  }

  if (process.env.CHANGELLY_CEFI_PUBLIC_KEY) {
    const publicKey = Buffer.from(
      process.env.CHANGELLY_CEFI_PUBLIC_KEY.replace(/^"|"$/g, ""),
      "base64"
    );

    return crypto.createHash("sha256").update(publicKey).digest("base64");
  }

  const publicKey = crypto.createPublicKey(getPrivateKey()).export({
    type: "pkcs1",
    format: "der",
  });

  return crypto.createHash("sha256").update(publicKey).digest("base64");
};

const request = async (method, params = {}) => {
  const payload = {
    jsonrpc: "2.0",
    id: `wego-${Date.now()}`,
    method,
    params,
  };

  const body = JSON.stringify(payload);
  const signature = crypto
    .sign("sha256", Buffer.from(body), getPrivateKey())
    .toString("base64");

  const res = await api.post("", body, {
    headers: {
      "X-Api-Key": getApiKey(),
      "X-Api-Signature": signature,
    },
  });

  if (res.data?.error) {
    const code = res.data.error.code;
    const message = res.data.error.message || "Changelly API error";

    throw {
      status: code === -32602 ? 422 : 400,
      message,
      details: res.data.error,
    };
  }

  return res.data?.result;
};

const firstResult = (result) => (Array.isArray(result) ? result[0] : result);

const getErrorMessage = (err) =>
  String(
    err?.message ||
      err?.details?.message ||
      err?.response?.data?.error?.message ||
      ""
  ).toLowerCase();

const isPairAvailabilityError = (err) => {
  const message = getErrorMessage(err);

  return (
    message.includes("pair") ||
    message.includes("currency") ||
    message.includes("not available") ||
    message.includes("temporarily disabled") ||
    message.includes("disabled") ||
    message.includes("unsupported")
  );
};

const isAmountAvailabilityError = (err) => {
  const message = getErrorMessage(err);

  return (
    message.includes("amount") ||
    message.includes("minimum") ||
    message.includes("maximum") ||
    message.includes("limit") ||
    message.includes("liquidity")
  );
};

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("Changelly Error:", err?.response?.data || err.details || err.message);
    const status = err.status || err?.response?.status || (err.code === "ECONNABORTED" ? 504 : 500);
    const isTimeout =
      err.code === "ECONNABORTED" ||
      err.code === "ETIMEDOUT" ||
      String(err.message || "").toLowerCase().includes("timeout");

    throw {
      status,
      message:
        isTimeout
          ? "Changelly is taking longer than expected. Please try another pair or amount."
          : err.message ||
            err?.response?.data?.error?.message ||
            err?.response?.data?.message ||
            "Changelly API error",
    };
  }
};

const normalizeCurrency = (currency) => {
  const ticker = inferCoinTicker(currency);
  const network = clean(
    currency.network ||
      currency.protocol ||
      currency.blockchain ||
      currency.ticker ||
      currency.coin
  );

  return {
    ticker,
    network,
    providerTicker: clean(currency.ticker || currency.coin),
    name: currency.fullName || currency.fullname || currency.name || ticker.toUpperCase(),
    image: currency.image || currency.icon || currency.iconUrl || "",
    enabled: currency.enabled !== false,
    isFiat: false,
    isAvailableFixed: Boolean(currency.fixRateEnabled),
    isAvailableFloat: currency.enabled !== false,
  };
};

const getCachedCurrencies = async () => {
  const now = Date.now();

  if (currencyCache && now - currencyCacheAt < CURRENCY_CACHE_TTL) {
    return currencyCache;
  }

  const result = await request("getCurrenciesFull", {});
  currencyCache = (Array.isArray(result) ? result : []).map(normalizeCurrency);
  currencyCacheAt = now;

  return currencyCache;
};

const getCurrencies = () => handle(getCachedCurrencies);

const getPairs = (fixed = false) =>
  handle(async () => {
    const cacheKey = fixed ? "fixed" : "float";
    const cached = pairCache.get(cacheKey);

    if (cached && Date.now() - cached.at < PAIR_CACHE_TTL) {
      return cached.value;
    }

    const [currencies, pairs] = await Promise.all([
      getCachedCurrencies(),
      request("getPairs", {
        txType: fixed ? "fixed" : "float",
      }),
    ]);

    const byProviderTicker = new Map();
    currencies.forEach((currency) => {
      const key = providerTicker(currency);
      const list = byProviderTicker.get(key) || [];
      list.push(currency);
      byProviderTicker.set(key, list);
    });

    const map = (Array.isArray(pairs) ? pairs : []).reduce((acc, pair) => {
      const fromCurrencies = byProviderTicker.get(clean(pair.from)) || [];
      const toCurrencies = byProviderTicker.get(clean(pair.to)) || [];

      fromCurrencies.forEach((fromCurrency) => {
        const fromKey = currencyKey(fromCurrency);
        const existing = new Set(acc[fromKey] || []);

        toCurrencies.forEach((toCurrency) => {
          existing.add(currencyKey(toCurrency));
        });

        acc[fromKey] = Array.from(existing);
      });

      return acc;
    }, {});

    pairCache.set(cacheKey, { at: Date.now(), value: map });
    return map;
  });

const normalizeEstimate = (estimate, payload) => {
  const fixed = Boolean(payload.fixed);
  const reverse = Boolean(payload.reverse);
  const amountTo = estimate?.amountTo || estimate?.result || "0";
  const amountFrom = estimate?.amountFrom || "";
  const fallbackFixedAmountTo =
    fixed && !estimate?.amountTo && amountFrom && estimate?.result
      ? subtract(multiply(amountFrom, estimate.result), estimate?.networkFee)
      : amountTo;
  const payoutAmount = fixed
    ? fallbackFixedAmountTo
    : subtract(amountTo, estimate?.networkFee);
  const estimatedAmount = reverse ? amountFrom : payoutAmount;

  return {
    estimatedAmount,
    amountFrom,
    amountTo: payoutAmount,
    networkFee: estimate?.networkFee || "0",
    rate: estimate?.rate || estimate?.result || "",
    min: estimate?.minFrom || estimate?.min || "",
    max: estimate?.maxFrom || estimate?.max || "",
    rateId: fixed ? estimate?.id : undefined,
    provider: "changelly",
  };
};

const unavailableQuote = async (payload, message, blockPair = false) => ({
  unavailable: true,
  blockPair,
  message,
  estimatedAmount: "",
  fromUsd: await getUsdAmountForCurrency(payload.from, payload.amount),
  toUsd: "0.00",
});

const getMarketUsdAmountForCurrency = async (currency, amountNumber) => {
  const ticker = inferCoinTicker(currency) || pricingTicker(currency);
  const coinId = COINGECKO_IDS[ticker];

  if (!coinId) return "0.00";

  const cached = usdPriceCache.get(coinId);
  let price = cached && Date.now() - cached.at < USD_CACHE_TTL ? cached.price : 0;

  if (!price) {
    const response = await axios.get(COINGECKO_SIMPLE_PRICE_URL, {
      params: {
        ids: coinId,
        vs_currencies: "usd",
      },
      timeout: 8000,
    });

    price = Number(response.data?.[coinId]?.usd);

    if (Number.isFinite(price) && price > 0) {
      usdPriceCache.set(coinId, {
        at: Date.now(),
        price,
      });
    }
  }

  return Number.isFinite(price) && price > 0 ? formatUsd(price * amountNumber) : "0.00";
};

const getUsdAmountForCurrency = async (currency, amount) => {
  const amountText = String(amount || "0");
  const amountNumber = Number(amountText);

  if (!Number.isFinite(amountNumber) || amountNumber <= 0) {
    return "0.00";
  }

  if (isUsdStable(currency)) {
    return formatUsd(amountNumber);
  }

  const from = pricingTicker(currency);
  const cacheKey = `${from}:${amountText}`;
  const cached = usdCache.get(cacheKey);

  if (cached && Date.now() - cached.at < USD_CACHE_TTL) {
    return cached.value;
  }

  const stableTickers = ["usdt", "usdc", "usdterc20", "usdttrc20", "usdceth", "usdcbsc"];

  for (const to of stableTickers) {
    if (from === to) continue;

    try {
      const result = await request("getExchangeAmount", [
        {
          from,
          to,
          amountFrom: amountText,
        },
      ]);
      const estimated = firstResult(result);
      const usdAmount = estimated?.amountTo || estimated?.result;

      if (usdAmount) {
        const value = formatUsd(usdAmount);
        usdCache.set(cacheKey, { at: Date.now(), value });
        return value;
      }
    } catch (err) {
      continue;
    }
  }

  try {
    const fallback = await getMarketUsdAmountForCurrency(currency, amountNumber);
    if (fallback !== "0.00") {
      usdCache.set(cacheKey, { at: Date.now(), value: fallback });
      return fallback;
    }
  } catch {
    // Keep USD display best-effort; quote availability should not depend on price lookup.
  }

  return "0.00";
};

const getEstimate = (payload) =>
  handle(async () => {
    const amount = cleanAmount(payload.amount);
    const params = {
      from: providerTicker(payload.from),
      to: providerTicker(payload.to),
    };

    if (payload.fixed && payload.reverse) {
      params.amountTo = amount;
    } else {
      params.amountFrom = amount;
    }

    try {
      const method = payload.fixed ? "getFixRateForAmount" : "getExchangeAmount";
      const result = await request(method, [params]);
      const estimate = firstResult(result);

      if (!estimate) {
        return unavailableQuote(
          payload,
          "This pair is not available for the selected rate mode.",
          true
        );
      }

      const normalized = normalizeEstimate(estimate, payload);
      const [fromUsd, toUsd] = await Promise.all([
        getUsdAmountForCurrency(payload.from, normalized.amountFrom || amount),
        getUsdAmountForCurrency(payload.to, normalized.amountTo || normalized.estimatedAmount),
      ]);

      return {
        ...normalized,
        fromUsd,
        toUsd,
      };
    } catch (err) {
      if (isPairAvailabilityError(err)) {
        return unavailableQuote(
          payload,
          "This pair is not available for the selected rate mode.",
          true
        );
      }

      if (isAmountAvailabilityError(err)) {
        return unavailableQuote(
          payload,
          err.message || "This amount is outside the available exchange limits."
        );
      }

      throw err;
    }
  });

const getRanges = (payload) =>
  handle(async () => {
    const params = [
      {
        from: providerTicker(payload.from),
        to: providerTicker(payload.to),
      },
    ];

    const result = await request("getPairsParams", params);
    const range = firstResult(result);

    if (!range) {
      return {
        unavailable: true,
        message: "Pair unavailable",
      };
    }

    return {
      min:
        (payload.fixed
          ? range.minAmountFixed || range.minFromFixed
          : range.minAmountFloat || range.minFromFloat) ||
        range.minFrom ||
        range.min ||
        "",
      max:
        (payload.fixed
          ? range.maxAmountFixed || range.maxFromFixed
          : range.maxAmountFloat || range.maxFromFloat) ||
        range.maxFrom ||
        range.max ||
        "",
    };
  });

const checkExchange = () =>
  handle(async () => ({
    canCreate: true,
  }));

const normalizeExchange = (exchange) => ({
  id: exchange.id,
  status: exchange.status === "new" ? "waiting" : exchange.status,
  type: exchange.type,
  tickerFrom: clean(exchange.currencyFrom),
  networkFrom: clean(exchange.currencyFrom),
  tickerTo: clean(exchange.currencyTo),
  networkTo: clean(exchange.currencyTo),
  amountFrom: exchange.amountExpectedFrom || exchange.amountFrom || "0",
  amountTo: subtract(exchange.amountExpectedTo || exchange.amountTo, exchange.networkFee),
  networkFee: exchange.networkFee || "0",
  addressFrom: exchange.payinAddress,
  extraIdFrom: exchange.payinExtraId,
  addressTo: exchange.payoutAddress,
  extraIdTo: exchange.payoutExtraId,
  refundAddress: exchange.refundAddress,
  refundExtraId: exchange.refundExtraId,
  validUntil: exchange.payTill || "",
  createdAt: exchange.createdAt ? new Date(exchange.createdAt / 1000).toISOString() : "",
});

const validateAddress = async (currency, address, extraId) => {
  if (!address) return;

  const result = await request("validateAddress", {
    currency: clean(currency),
    address,
    extraId: extraId || undefined,
  });
  const valid =
    result === true ||
    result?.valid === true ||
    result?.result === true ||
    result?.isValid === true;

  if (!valid) {
    throw {
      status: 400,
      message: `Invalid ${clean(currency).toUpperCase()} address.`,
    };
  }
};

const createExchange = (payload) =>
  handle(async () => {
    const params = {
      from: clean(payload.providerTickerFrom || payload.tickerFrom),
      to: clean(payload.providerTickerTo || payload.tickerTo),
      address: payload.addressTo,
    };

    if (payload.extraIdTo) {
      params.extraId = payload.extraIdTo;
    }

    if (payload.userRefundAddress) {
      params.refundAddress = payload.userRefundAddress;
    }

    if (payload.userRefundExtraId) {
      params.refundExtraId = payload.userRefundExtraId;
    }

    await validateAddress(params.to, params.address, params.extraId);

    if (params.refundAddress) {
      await validateAddress(params.from, params.refundAddress, params.refundExtraId);
    }

    if (payload.fixed) {
      if (!params.refundAddress) {
        throw {
          status: 400,
          message: "Refund address is required for Changelly fixed-rate exchanges",
        };
      }

      if (!payload.rateId) {
        throw {
          status: 400,
          message: "A valid fixed-rate quote is required before creating this exchange",
        };
      }

      params.rateId = payload.rateId;

      if (payload.reverse) {
        params.amountTo = cleanAmount(payload.amount);
      } else {
        params.amountFrom = cleanAmount(payload.amount);
      }

      const result = await request("createFixTransaction", params);
      return normalizeExchange(result);
    }

    params.amountFrom = cleanAmount(payload.amount);

    const result = await request("createTransaction", params);
    return normalizeExchange(result);
  });

const getExchange = (id) =>
  handle(async () => {
    const result = await request("getTransactions", {
      id,
    });
    const exchange = firstResult(result);

    if (!exchange) {
      throw {
        status: 404,
        message: "Exchange not found",
      };
    }

    return normalizeExchange(exchange);
  });

const confirmExchange = (payload) =>
  handle(async () => ({
    confirmed: true,
    id: payload.id,
  }));

module.exports = {
  getCurrencies,
  getPairs,
  getEstimate,
  getRanges,
  checkExchange,
  createExchange,
  getExchange,
  confirmExchange,
  getUsdAmountForCurrency,
};
