const cefiProvider = require("./changelly");
const omnibridge = require("./omnibridge");
const bridgers = require("./bridgers");
const sushi = require("./sushi");
const sideshift = require("./sideshift");
const changellydefi = require("./changellyDefi");
const xswapv2 = require("../contracts/xswapAdapter");
const { clean, tokenKey } = require("./aggregatorUtils");

const providers = {
  sushi,
  sideshift,
  changellydefi,
  bridgers,
  omnibridge,
};

const contractAdapters = clean(process.env.XSWAP_ENABLED || "true") === "false" ? {} : {
  xswapv2,
};

const routeSources = {
  ...providers,
  ...contractAdapters,
};

const providerAliases = {
  automatic: "auto",
  bestpartnerroute: "auto",
  changelly: "changellydefi",
  changelly_defi: "changellydefi",
  sideshiftai: "sideshift",
  side_shift: "sideshift",
  side_shift_ai: "sideshift",
};

const providerKey = (value) => {
  const normalized = String(value || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");
  return providerAliases[normalized] || normalized;
};

const defaultProviderOrder = ["sushi", "sideshift", "changellydefi", "bridgers", "omnibridge"];
const configuredProviderOrder = String(process.env.DEFI_AUTO_PROVIDERS || "")
  .split(",")
  .map(providerKey)
  .filter((name) => providers[name]);
const providerOrder = configuredProviderOrder.length ? configuredProviderOrder : defaultProviderOrder;
const contractAdapterOrder = Object.keys(contractAdapters);
const routeSourceOrder = [...providerOrder, ...contractAdapterOrder];
const AUTO_PROVIDER_TIMEOUT_MS = Number(process.env.DEFI_AUTO_PROVIDER_TIMEOUT_MS || 10000);
const RANGE_PROBE_AMOUNT = String(process.env.DEFI_RANGE_PROBE_AMOUNT || "1");

const providerFromExchangeId = (value) => {
  const id = String(value || "").trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(id)) {
    return "changellydefi";
  }
  if (id.startsWith("changelly-") || id.startsWith("changellydefi-")) return "changellydefi";
  if (id.startsWith("sushi-") || id.startsWith("sushiswap-")) return "sushi";
  if (id.startsWith("sideshift-") || id.startsWith("side-shift-")) return "sideshift";
  if (id.startsWith("bridgers-") || id.startsWith("bridger-")) return "bridgers";
  if (id.startsWith("omnibridge-") || id.startsWith("omni-")) return "omnibridge";
  return "";
};

const concreteProvider = (...values) => {
  for (const value of values) {
    const providerName = providerKey(value);
    if (providers[providerName]) return providerName;
  }

  return "";
};

let tokenCache = null;
let tokenCacheAt = 0;
const TOKEN_CACHE_TTL = 5 * 60 * 1000;
let pairCache = null;
let pairCacheAt = 0;
const PAIR_CACHE_TTL = 2 * 60 * 1000;

const isUnavailableQuote = (quote = {}) =>
  quote.unavailable || !Number.isFinite(Number(quote.estimatedAmount)) || Number(quote.estimatedAmount) <= 0;

const rawValue = (...values) => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text && text.toLowerCase() !== "null" && text.toLowerCase() !== "undefined") return text;
  }

  return "";
};

const readPath = (source, path) =>
  path.split(".").reduce((value, key) => (value && value[key] !== undefined ? value[key] : undefined), source);

const rawField = (source, paths) => rawValue(...paths.map((path) => readPath(source, path)));

const rangeFromSource = (source = {}) => ({
  min: rawValue(
    source.min,
    source.minAmount,
    source.minFrom,
    source.minDepositAmount,
    source.depositMin,
    rawField(source.raw || {}, [
      "min",
      "minAmount",
      "minFrom",
      "minDepositAmount",
      "minDepositCoinAmt",
      "depositMin",
      "depositCoinMinAmt",
      "limits.min",
      "range.min",
    ])
  ),
  max: rawValue(
    source.max,
    source.maxAmount,
    source.maxFrom,
    source.maxDepositAmount,
    source.depositMax,
    rawField(source.raw || {}, [
      "max",
      "maxAmount",
      "maxFrom",
      "maxDepositAmount",
      "maxDepositCoinAmt",
      "depositMax",
      "depositCoinMaxAmt",
      "limits.max",
      "range.max",
    ])
  ),
});

const positiveNumber = (value) => {
  const number = Number(String(value ?? "").replace(/,/g, ""));
  return Number.isFinite(number) && number > 0 ? number : null;
};

const hasRange = (range = {}) => Boolean(rawValue(range.min, range.max));

const quotePayloadForProvider = (payload = {}, providerName, from, to) => ({
  ...payload,
  provider: providerName,
  from,
  to,
});

const withTimeout = (promise, providerName) => {
  let timer;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(
      () =>
        reject({
          status: 503,
          message: `${providerName} did not respond before the auto-router timeout.`,
        }),
      AUTO_PROVIDER_TIMEOUT_MS
    );
  });

  return Promise.race([promise, timeout]).finally(() => clearTimeout(timer));
};

const safeProviderCall = async (providerName, fn) => {
  try {
    return await withTimeout(fn(routeSources[providerName]), providerName);
  } catch (err) {
    return {
      error: err,
      providerName,
    };
  }
};

const isSameChainRoute = (payload = {}) => {
  const fromNetwork = clean(payload.from?.network || payload.from?.raw?.network);
  const toNetwork = clean(payload.to?.network || payload.to?.raw?.network);
  const fromChainId = rawValue(payload.from?.chainId, payload.from?.raw?.chainId);
  const toChainId = rawValue(payload.to?.chainId, payload.to?.raw?.chainId);

  if (fromChainId && toChainId) return clean(fromChainId) === clean(toChainId);
  return Boolean(fromNetwork && toNetwork && fromNetwork === toNetwork);
};

const requestedRouteProvider = (payload = {}) => {
  const providerName = providerKey(payload.routeProvider || payload.routedProvider || payload.lockedProvider);
  return providers[providerName] ? providerName : "";
};

const quoteProviderOrder = (payload = {}) => {
  const lockedProvider = requestedRouteProvider(payload);
  return lockedProvider ? [lockedProvider] : routeSourceOrder;
};

const loadProviderTokens = async () => {
  const entries = await Promise.all(
    routeSourceOrder.map(async (providerName) => {
      const result = await safeProviderCall(providerName, (provider) => provider.getTokens({}));
      const tokens = Array.isArray(result) ? result : [];

      return [providerName, tokens.filter((token) => token?.enabled !== false)];
    })
  );

  return Object.fromEntries(entries);
};

const tokenMatches = (candidate = {}, selected = {}) => {
  if (tokenKey(candidate) === tokenKey(selected)) return true;

  const candidateAddress = clean(candidate.contractAddress || candidate.providerTicker || candidate.raw?.address);
  const selectedAddress = clean(selected.contractAddress || selected.providerTicker || selected.raw?.address);
  return Boolean(candidateAddress && selectedAddress && candidateAddress === selectedAddress);
};

const providerTokenFor = async (providerName, selected = {}) => {
  const rawProviderTokens = selected.raw?.providerTokens;
  const embedded = rawProviderTokens && rawProviderTokens[providerName];

  if (rawProviderTokens && typeof rawProviderTokens === "object") {
    return embedded || null;
  }

  if (embedded) return embedded;

  const tokensByProvider = await getTokensByProvider();
  return (tokensByProvider[providerName] || []).find((token) => tokenMatches(token, selected));
};

const mergeToken = (current, token, providerName) => {
  const providerTokens = {
    ...(current?.raw?.providerTokens || {}),
    [providerName]: token,
  };
  const providersList = Array.from(new Set([...(current?.raw?.providers || []), providerName]));

  return {
    ...(current || token),
    ticker: clean(current?.ticker || token.ticker),
    network: clean(current?.network || token.network),
    providerTicker: current?.providerTicker || token.providerTicker,
    name: current?.name || token.name,
    image: current?.image || token.image || "",
    enabled: current?.enabled !== false && token.enabled !== false,
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: current?.chainId || token.chainId,
    contractAddress: current?.contractAddress || token.contractAddress,
    decimals: current?.decimals ?? token.decimals,
    provider: "auto",
    raw: {
      ...(current?.raw || {}),
      providers: providersList,
      providerTokens,
    },
  };
};

const getTokensByProvider = async () => {
  const now = Date.now();
  if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) return tokenCache;

  tokenCache = await loadProviderTokens();
  tokenCacheAt = now;

  return tokenCache;
};

const loadProviderPairs = async () => {
  const entries = await Promise.all(
    routeSourceOrder.map(async (providerName) => {
      const result = await safeProviderCall(providerName, (provider) => provider.getPairs({}));
      const pairMap = result && !result.error && typeof result === "object" && !Array.isArray(result)
        ? result
        : {};

      return [providerName, pairMap];
    })
  );

  return Object.fromEntries(entries);
};

const getPairsByProvider = async () => {
  const now = Date.now();
  if (pairCache && now - pairCacheAt < PAIR_CACHE_TTL) return pairCache;

  pairCache = await loadProviderPairs();
  pairCacheAt = now;

  return pairCache;
};

const pairTokenKeys = (pairMap = {}) => {
  const keys = new Set();

  Object.entries(pairMap).forEach(([fromKey, toKeys]) => {
    const cleanFrom = clean(fromKey);
    if (!cleanFrom || !Array.isArray(toKeys) || toKeys.length === 0) return;

    keys.add(cleanFrom);
    toKeys.forEach((toKey) => {
      const cleanTo = clean(toKey);
      if (cleanTo) keys.add(cleanTo);
    });
  });

  return keys;
};

const providerSupportsPair = (providerName, from, to, pairsByProvider = {}) => {
  const pairMap = pairsByProvider[providerName] || {};
  const fromKey = tokenKey(from);
  const toKey = tokenKey(to);
  const toKeys = pairMap[fromKey] || pairMap[clean(fromKey)] || [];

  return Array.isArray(toKeys) && toKeys.map(clean).includes(clean(toKey));
};

const getTokens = async () => {
  const [tokensByProvider, pairsByProvider] = await Promise.all([
    getTokensByProvider(),
    getPairsByProvider(),
  ]);
  const merged = new Map();

  for (const providerName of routeSourceOrder) {
    const availableKeys = pairTokenKeys(pairsByProvider[providerName] || {});

    for (const token of tokensByProvider[providerName] || []) {
      const key = tokenKey(token);
      if (!key) continue;
      if (availableKeys.size > 0 && !availableKeys.has(key)) continue;

      merged.set(key, mergeToken(merged.get(key), token, providerName));
    }
  }

  return Array.from(merged.values());
};

const getPairs = async () => {
  const [tokensByProvider, pairsByProvider] = await Promise.all([
    getTokensByProvider(),
    getPairsByProvider(),
  ]);
  const merged = {};

  for (const providerName of routeSourceOrder) {
    const pairMap = pairsByProvider[providerName] || {};
    const providerTokenKeys = new Set((tokensByProvider[providerName] || []).map(tokenKey).filter(Boolean));

    Object.entries(pairMap || {}).forEach(([fromKey, toKeys]) => {
      if (!Array.isArray(toKeys)) return;
      const cleanFrom = clean(fromKey);
      if (!providerTokenKeys.has(cleanFrom)) return;

      const existing = new Set(merged[cleanFrom] || []);

      toKeys.forEach((toKey) => {
        const cleanTo = clean(toKey);
        if (cleanTo && providerTokenKeys.has(cleanTo)) existing.add(cleanTo);
      });

      if (existing.size > 0) {
        merged[cleanFrom] = Array.from(existing);
      }
    });
  }

  return merged;
};

const quoteCandidateSummary = (candidates = []) =>
  candidates.map((candidate) => ({
    provider: candidate.providerName,
    unavailable: Boolean(candidate.unavailable || candidate.quote?.unavailable),
    estimatedAmount: candidate.quote?.estimatedAmount || "",
    message: candidate.message || candidate.quote?.message || "",
  }));

const routedQuote = (providerName, quote, candidates = []) => ({
  ...quote,
  provider: contractAdapters[providerName] ? "auto" : providerName,
  routedProvider: contractAdapters[providerName] ? "auto" : providerName,
  routeAdapter: contractAdapters[providerName] ? providerName : quote.routeAdapter,
  raw: {
    ...(quote?.raw || {}),
    provider: contractAdapters[providerName] ? "auto" : providerName,
    routeAdapter: contractAdapters[providerName] ? providerName : quote.routeAdapter || quote?.raw?.routeAdapter,
    routeKind: contractAdapters[providerName] ? "contract" : quote?.raw?.routeKind,
    quote: quote?.raw || quote,
    candidates: quoteCandidateSummary(candidates),
  },
});

const getQuote = async (payload = {}) => {
  const activeProviderOrder = quoteProviderOrder(payload);
  const pairsByProvider = await getPairsByProvider();
  const candidates = await Promise.all(
    activeProviderOrder.map(async (providerName) => {
      const from = await providerTokenFor(providerName, payload.from);
      const to = await providerTokenFor(providerName, payload.to);

      if (!from || !to) {
        return {
          providerName,
          unavailable: true,
          message: `${providerName} does not list both selected tokens.`,
        };
      }

      if (!providerSupportsPair(providerName, from, to, pairsByProvider)) {
        return {
          providerName,
          unavailable: true,
          message: `${providerName} does not support this token pair.`,
        };
      }

      const result = await safeProviderCall(providerName, (provider) =>
        provider.getQuote(quotePayloadForProvider(payload, providerName, from, to))
      );

      if (result?.error) {
        return {
          providerName,
          unavailable: true,
          message: result.error?.message || `${providerName} could not quote this route.`,
          error: result.error,
        };
      }

      return {
        providerName,
        quote: result,
      };
    })
  );

  const available = candidates
    .filter((candidate) => candidate.quote && !isUnavailableQuote(candidate.quote))
    .sort((left, right) => Number(right.quote.estimatedAmount) - Number(left.quote.estimatedAmount));

  if (available.length) {
    const sameChainSushiWinner = isSameChainRoute(payload)
      ? available.find((candidate) => candidate.providerName === "sushi")
      : null;
    const winner = sameChainSushiWinner || available[0];
    return routedQuote(winner.providerName, winner.quote, candidates);
  }

  const fallback = candidates.find((candidate) => candidate.quote) || candidates.find((candidate) => candidate.message);
  const fromUsd = await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount);

  return {
    unavailable: true,
    message:
      fallback?.quote?.message ||
      fallback?.message ||
      "No DeFi provider can quote this route right now.",
    estimatedAmount: "",
    amountFrom: String(payload.amount || ""),
    amountTo: "",
    fromUsd,
    toUsd: "0.00",
    blockPair: true,
    provider: "auto",
    raw: {
      candidates,
    },
  };
};

const routeProviderFromQuote = (quote = {}) => {
  const providerName = providerKey(
    quote.provider ||
      quote.routedProvider ||
      quote.raw?.provider ||
      quote.quote?.provider ||
      quote.routeProvider
  );

  return providers[providerName] ? providerName : "";
};

const contractAdapterFromQuote = (quote = {}) => {
  const adapterName = providerKey(
    quote.routeAdapter ||
      quote.raw?.routeAdapter ||
      quote.quote?.routeAdapter ||
      quote.raw?.quote?.routeAdapter ||
      quote.raw?.quote?.raw?.routeAdapter
  );

  return contractAdapters[adapterName] ? adapterName : "";
};

const unwrapQuoteForProvider = (quote = {}) => quote.quote || quote.raw?.quote || quote.raw || quote;

const createSwap = async (payload = {}) => {
  const adapterName = contractAdapterFromQuote(payload.quote);

  if (adapterName) {
    const from = await providerTokenFor(adapterName, payload.from);
    const to = await providerTokenFor(adapterName, payload.to);

    if (!from || !to) {
      throw {
        status: 400,
        message: "The XSwap contract route no longer lists both selected tokens. Refresh the quote.",
      };
    }

    const result = await contractAdapters[adapterName].createSwap({
      ...payload,
      provider: "auto",
      routeProvider: "auto",
      routedProvider: "auto",
      routeAdapter: adapterName,
      from,
      to,
      quote: unwrapQuoteForProvider(payload.quote),
    });

    return {
      ...result,
      provider: "auto",
      routedProvider: "auto",
      routeAdapter: adapterName,
    };
  }

  const providerName = routeProviderFromQuote(payload.quote);

  if (!providerName) {
    throw {
      status: 400,
      message: "A fresh auto-routed DeFi quote is required before creating this swap.",
    };
  }

  const from = await providerTokenFor(providerName, payload.from);
  const to = await providerTokenFor(providerName, payload.to);

  if (!from || !to) {
    throw {
      status: 400,
      message: "The winning DeFi provider no longer lists both selected tokens. Refresh the quote.",
    };
  }

  const pairsByProvider = await getPairsByProvider();
  if (!providerSupportsPair(providerName, from, to, pairsByProvider)) {
    throw {
      status: 400,
      message: `${providerName} no longer supports the selected token pair. Refresh the quote.`,
    };
  }

  const result = await providers[providerName].createSwap({
    ...payload,
    provider: providerName,
    from,
    to,
    quote: unwrapQuoteForProvider(payload.quote),
  });

  return {
    ...result,
    provider: providerName,
    routedProvider: providerName,
  };
};

const rangeCandidate = async (providerName, payload = {}, pairsByProvider = {}) => {
  const from = await providerTokenFor(providerName, payload.from);
  const to = await providerTokenFor(providerName, payload.to);

  if (!from || !to) {
    return {
      providerName,
      unavailable: true,
      message: `${providerName} does not list both selected tokens.`,
    };
  }

  if (!providerSupportsPair(providerName, from, to, pairsByProvider)) {
    return {
      providerName,
      unavailable: true,
      message: `${providerName} does not support this token pair.`,
    };
  }

  const providerPayload = quotePayloadForProvider(
    {
      ...payload,
      amount: payload.amount || RANGE_PROBE_AMOUNT,
    },
    providerName,
    from,
    to
  );
  let range = {};
  let quote = null;
  let message = "";

  if (typeof routeSources[providerName]?.getRanges === "function") {
    const rangeResult = await safeProviderCall(providerName, (provider) =>
      provider.getRanges(providerPayload)
    );

    if (rangeResult?.error) {
      message = rangeResult.error?.message || "";
    } else {
      range = rangeFromSource(rangeResult);
    }
  }

  if (!hasRange(range) || clean(range.min) === "0") {
    const quoteResult = await safeProviderCall(providerName, (provider) =>
      provider.getQuote(providerPayload)
    );

    if (quoteResult?.error) {
      message = message || quoteResult.error?.message || `${providerName} could not quote this route.`;
    } else {
      quote = quoteResult;
      const quoteRange = rangeFromSource(quoteResult);
      range = {
        min: rawValue(range.min, quoteRange.min),
        max: rawValue(range.max, quoteRange.max),
      };
    }
  }

  return {
    providerName,
    range,
    quote,
    unavailable: !quote || isUnavailableQuote(quote),
    message: message || quote?.message || "",
  };
};

const mergeRangeCandidates = (candidates = []) => {
  const usable = candidates.filter((candidate) => candidate.quote || hasRange(candidate.range));
  const openMinimum = usable.some((candidate) => candidate.quote && !isUnavailableQuote(candidate.quote) && !positiveNumber(candidate.range?.min));
  const openMaximum = usable.some((candidate) => candidate.quote && !isUnavailableQuote(candidate.quote) && !positiveNumber(candidate.range?.max));
  const mins = usable
    .map((candidate) => positiveNumber(candidate.range?.min))
    .filter((value) => value !== null);
  const maxes = usable
    .map((candidate) => positiveNumber(candidate.range?.max))
    .filter((value) => value !== null);

  return {
    min: openMinimum || mins.length === 0 ? "0" : String(Math.min(...mins)),
    max: openMaximum || maxes.length === 0 ? "" : String(Math.max(...maxes)),
    provider: "auto",
    raw: {
      candidates: candidates.map((candidate) => ({
        provider: candidate.providerName,
        unavailable: Boolean(candidate.unavailable),
        min: candidate.range?.min || "",
        max: candidate.range?.max || "",
        estimatedAmount: candidate.quote?.estimatedAmount || "",
        message: candidate.message || "",
      })),
    },
  };
};

const getRanges = async (payload = {}) => {
  const pairsByProvider = await getPairsByProvider();
  const candidates = await Promise.all(
    routeSourceOrder.map((providerName) => rangeCandidate(providerName, payload, pairsByProvider))
  );

  return mergeRangeCandidates(candidates);
};

const getNetworks = async () => {
  const results = await Promise.all(
    providerOrder.map(async (providerName) => {
      const provider = providers[providerName];
      if (typeof provider.getNetworks !== "function") return [];

      const result = await safeProviderCall(providerName, (source) => source.getNetworks({}));
      return Array.isArray(result) ? result : [];
    })
  );

  return results.flat();
};

const getHealth = async () => {
  const results = await Promise.all(
    providerOrder.map(async (providerName) => {
      const result = await safeProviderCall(providerName, (provider) =>
        typeof provider.getHealth === "function" ? provider.getHealth() : { provider: providerName, ok: true }
      );

      return result?.error
        ? { provider: providerName, ok: false, message: result.error.message }
        : { provider: providerName, ok: true, data: result };
    })
  );

  return {
    provider: "auto",
    ok: results.some((result) => result.ok),
    providers: results,
  };
};

const resolveProviderFromPayload = (payload = {}) =>
  concreteProvider(
    payload.routedProvider,
    payload.routeProvider,
    payload.provider,
    providerFromExchangeId(payload.intentId || payload.intent_id || payload.id || payload.orderId)
  );

const resolveContractAdapterFromPayload = (payload = {}) => {
  const adapterName = providerKey(
    payload.routeAdapter ||
      payload.adapter ||
      payload.raw?.routeAdapter ||
      payload.raw?.adapter ||
      payload.quote?.routeAdapter ||
      payload.quote?.raw?.routeAdapter
  );
  if (contractAdapters[adapterName]) return adapterName;

  const id = String(payload.intentId || payload.intent_id || payload.id || payload.orderId || "").toLowerCase();
  if (id.startsWith("xswap-v2-") || id.startsWith("xswapv2-")) return "xswapv2";

  return "";
};

const getExchange = async (id, payload = {}) => {
  const adapterName = resolveContractAdapterFromPayload({ ...payload, id });

  if (adapterName && typeof contractAdapters[adapterName].getExchange === "function") {
    return contractAdapters[adapterName].getExchange(id, {
      ...payload,
      provider: "auto",
      routeProvider: "auto",
      routedProvider: "auto",
      routeAdapter: adapterName,
    });
  }

  const providerName = resolveProviderFromPayload({ ...payload, id });

  if (providerName && typeof providers[providerName].getExchange === "function") {
    return providers[providerName].getExchange(id, {
      ...payload,
      provider: providerName,
      routeProvider: providerName,
      routedProvider: providerName,
    });
  }

  throw {
    status: 400,
    message: "The concrete DeFi provider is required to poll this auto-routed exchange.",
  };
};

const addApproval = async (payload = {}) => {
  const adapterName = resolveContractAdapterFromPayload(payload);

  if (adapterName && typeof contractAdapters[adapterName].addApproval === "function") {
    return contractAdapters[adapterName].addApproval({
      ...payload,
      provider: "auto",
      routeProvider: "auto",
      routedProvider: "auto",
      routeAdapter: adapterName,
    });
  }

  const providerName = resolveProviderFromPayload(payload);

  if (providerName && typeof providers[providerName].addApproval === "function") {
    return providers[providerName].addApproval({
      ...payload,
      provider: providerName,
      routeProvider: providerName,
      routedProvider: providerName,
    });
  }

  return {
    accepted: true,
  };
};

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
