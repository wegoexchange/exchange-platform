const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const cefiProvider = require("./changelly");
const { attachAxiosLogging } = require("../utils/requestLogger");
const {
  clean,
  cleanUpper,
  baseTicker,
  decimalToUnits,
  deviceNo,
  isNativeAddress,
  multiplyDecimal,
  normalizeWalletAddress,
  reconcileUsd,
  toProviderError,
  unitsToDecimal,
  unwrap,
} = require("./aggregatorUtils");

const OMNIBRIDGE_API_BASE = process.env.OMNIBRIDGE_API_BASE || "https://api.omnibridge.pro";
const OMNIBRIDGE_SOURCE_FLAG = process.env.OMNIBRIDGE_SOURCE_FLAG || "WEGOWALLET";

const ensureApiBaseConfigured = () => {
  if (OMNIBRIDGE_API_BASE.includes("labs.en.allchainbridge.com")) {
    throw {
      status: 500,
      message:
        "OMNIBRIDGE_API_BASE is set to the documentation site. Set it to the OmniBridge API host supplied by OmniBridge.",
    };
  }
};

const api = axios.create({
  baseURL: OMNIBRIDGE_API_BASE,
  headers: { "Content-Type": "application/json" },
  timeout: Number(process.env.OMNIBRIDGE_TIMEOUT_MS || 45000),
});
attachAxiosLogging(api, "omnibridge");

axiosRetry(api, {
  retries: 2,
  retryDelay: axiosRetry.exponentialDelay,
});

let tokenCache = null;
let tokenCacheAt = 0;
const TOKEN_CACHE_TTL = 5 * 60 * 1000;
const orderCache = new Map();
const ORDER_CACHE_TTL = 24 * 60 * 60 * 1000;

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("OmniBridge Error:", err?.response?.data || err.details || err.message);
    throw toProviderError("OmniBridge", err);
  }
};

const post = async (path, payload = {}) => {
  ensureApiBaseConfigured();
  return unwrap("OmniBridge", await api.post(path, payload));
};

const rawValue = (...values) => {
  for (const value of values) {
    const text = String(value ?? "").trim();
    if (text && text.toLowerCase() !== "null" && text.toLowerCase() !== "undefined") {
      return text;
    }
  }

  return "";
};

const readPath = (source, path) =>
  path.split(".").reduce((value, key) => (value && value[key] !== undefined ? value[key] : undefined), source);

const rawField = (source, paths) => rawValue(...paths.map((path) => readPath(source, path)));

const normalizeOrderStatus = (status) => {
  const value = clean(status);
  const compact = value.replace(/[\s_-]+/g, "");

  if (!value) return "waiting";
  if (
    ["success", "succeeded", "complete", "completed", "finish", "finished", "done"].includes(value) ||
    ["receivecomplete", "refundcomplete", "refreshcomplete"].includes(compact)
  ) {
    return "finished";
  }
  if (
    ["fail", "failed", "error", "expired", "cancel", "cancelled", "canceled", "timeout"].includes(value) ||
    compact === "waitkyc"
  ) {
    return "failed";
  }
  if (["refund", "refunded"].includes(value)) return "refunded";
  if (
    ["confirm", "confirming", "confirmation"].includes(value) ||
    ["waitconfirm", "alreadyconfirm", "alreadyconfirmed"].includes(compact)
  ) {
    return "confirming";
  }
  if (
    ["exchange", "exchanging", "processing", "process"].includes(value) ||
    ["waitexchangepush", "waitexchangereturn"].includes(compact)
  ) {
    return "exchanging";
  }
  if (
    ["send", "sending", "sent"].includes(value) ||
    ["waitreceivesend", "waitreceiveconfirm", "waitrefundsend", "waitrefundconfirm"].includes(compact)
  ) {
    return "sending";
  }
  if (
    ["wait", "waiting", "pending", "new", "created", "create"].includes(value) ||
    ["waitdeposits", "waitdepositsend", "waitdeposit", "waitsend"].includes(compact)
  ) {
    return "waiting";
  }

  return value;
};

const statusFromOrder = (order = {}) => {
  const fields = [
    "detailState",
    "orderState",
    "depositCoinState",
    "status",
    "orderStatus",
    "state",
    "tradeState",
    "tradeStatus",
    "exchangeStatus",
  ];
  const rawStatuses = fields.map((field) => rawField(order, [field])).filter(Boolean);
  const statuses = rawStatuses.map(normalizeOrderStatus);

  if (statuses.includes("finished")) return "finished";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("refunded")) return "refunded";
  if (statuses.includes("sending")) return "sending";
  if (statuses.includes("exchanging")) return "exchanging";
  if (statuses.includes("confirming")) return "confirming";
  if (rawField(order, ["depositTxid", "hashIn", "fromHash", "txHashIn"])) return "confirming";

  return statuses.find(Boolean) || "waiting";
};

const extractAmountRange = (source = {}) => ({
  min: rawField(source, [
    "min",
    "minAmount",
    "minFrom",
    "minDepositAmount",
    "minDepositCoinAmt",
    "depositMin",
    "depositCoinMinAmt",
    "limits.min",
    "range.min",
  ]),
  max: rawField(source, [
    "max",
    "maxAmount",
    "maxFrom",
    "maxDepositAmount",
    "maxDepositCoinAmt",
    "depositMax",
    "depositCoinMaxAmt",
    "limits.max",
    "range.max",
  ]),
});

const amountFromResult = (source, quote, payload) => {
  const fromLots = rawField(source, ["fromTokenAmount", "depositTokenAmount", "txData.fromTokenAmount"]);

  return (
    rawValue(
      payload.amount,
      rawField(source, ["depositCoinAmt", "depositAmount", "amountFrom", "fromAmount"]),
      rawField(quote, ["depositCoinAmt", "amountFrom", "fromAmount"])
    ) ||
    (fromLots ? unitsToDecimal(fromLots, payload.from?.decimals || 18) : "")
  );
};

const amountToResult = (source, quote, payload) => {
  const toLots = rawValue(
    rawField(source, ["toTokenAmount", "receiveTokenAmount", "amountOut", "dstTokenAmount", "txData.toTokenAmount"]),
    rawField(quote, ["toTokenAmount", "receiveTokenAmount", "amountOut", "dstTokenAmount"])
  );

  return (
    rawValue(
      rawField(source, ["receiveCoinAmt", "receiveAmount", "amountTo", "toAmount", "destinationCoinAmt"]),
      rawField(quote, ["receiveCoinAmt", "receiveAmount", "amountTo", "toAmount"]),
      quote.instantRate ? multiplyDecimal(payload.amount, quote.instantRate) : ""
    ) ||
    (toLots ? unitsToDecimal(toLots, payload.to?.decimals || 18) : "")
  );
};

const looksLikeWalletTxData = (value) => {
  if (!value) return false;
  if (typeof value === "string") return value.length > 20;
  if (typeof value !== "object") return false;

  return [
    "transaction",
    "serializedTransaction",
    "rawTransaction",
    "tx",
    "to",
    "data",
    "callData",
  ].some((key) => value[key]);
};

const walletTxData = (...values) =>
  values.find((value) => looksLikeWalletTxData(value)) || null;

const nativeSendTickers = new Set([
  "ada",
  "avax",
  "bch",
  "bnb",
  "btc",
  "dash",
  "doge",
  "dot",
  "etc",
  "eth",
  "flow",
  "hbar",
  "iost",
  "kaspa",
  "klay",
  "ltc",
  "matic",
  "pol",
  "sol",
  "sui",
  "theta",
  "ton",
  "trx",
  "vet",
  "xlm",
  "xrp",
  "xdc",
]);

const isNativeTransferCurrency = (currency = {}) => {
  const ticker = clean(baseTicker(currency.ticker || currency.symbol || currency.providerTicker || currency.coinCode));
  const network = clean(currency.network || currency.chainId || currency.chain || "");
  const contractAddress = rawValue(
    currency.contractAddress,
    currency.raw?.contact,
    currency.raw?.address,
    currency.raw?.contractAddress,
    currency.raw?.tokenAddress
  );

  if (contractAddress && !isNativeAddress(contractAddress)) return false;

  return nativeSendTickers.has(ticker) || (ticker && ticker === clean(baseTicker(network)));
};

const transferPayload = ({ address, amount, payload }) => {
  if (!address || !amount) return null;
  if (!isNativeTransferCurrency(payload.from)) return null;

  return {
    kind: "native-transfer",
    to: address,
    amount: String(amount),
    ticker: clean(baseTicker(payload.from?.ticker)),
    network: clean(payload.from?.network || payload.from?.chainId),
    decimals: Number(payload.from?.decimals || 18),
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
  orderCache.set(order.id, {
    cachedAt: Date.now(),
    order,
  });

  return order;
};

const getCachedOrder = (id) => {
  pruneOrderCache();

  const entry = orderCache.get(String(id || ""));
  return entry?.order || null;
};

const omniCoinCode = (token) => {
  const directCoinCode = rawValue(token.coinCode);
  if (directCoinCode) return directCoinCode;

  const coinCode = cleanUpper(token.symbol || token.tokenSymbol || token.name);
  const mainNetwork = cleanUpper(token.mainNetwork || token.chain || token.chainName);

  if (mainNetwork && !coinCode.includes("(")) return `${coinCode}(${mainNetwork})`;
  return coinCode;
};

const unsupportedCoinSet = (token = {}) =>
  new Set(
    String(token.noSupportCoin || "")
      .split(",")
      .map(clean)
      .filter(Boolean)
  );

const normalizeToken = (token) => {
  const symbol = baseTicker(token.coinCode || token.symbol || token.tokenSymbol || token.name);
  const chain = clean(token.mainNetwork || token.chain || token.chainName || token.chainId || symbol);
  const contact = rawValue(token.contact, token.address, token.contractAddress, token.tokenAddress);
  const providerTicker = omniCoinCode(token);

  return {
    ticker: symbol,
    network: chain || symbol,
    providerTicker: providerTicker || contact || symbol,
    name: token.fullName || token.coinName || token.name || token.tokenName || symbol.toUpperCase(),
    image: token.coinImageUrl || token.icon || token.logoURI || token.logoUrl || "",
    enabled:
      token.available !== false &&
      token.enable !== false &&
      token.exchangeEnable !== false &&
      token.isSupportAdvanced !== false,
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: token.mainNetwork || token.chainId || token.chain || token.chainName,
    contractAddress: contact,
    decimals: Number(token.coinDecimal || token.decimals || token.precision || token.accuracy || 18),
    provider: "omnibridge",
    raw: token,
  };
};

const omniCurrencyCoinCode = (currency = {}) =>
  rawValue(currency.raw?.coinCode, currency.providerTicker, currency.ticker);

const omniCurrencyContact = (currency = {}) =>
  rawValue(
    currency.raw?.contact,
    currency.raw?.address,
    currency.raw?.contractAddress,
    currency.raw?.tokenAddress,
    currency.contractAddress
  );

const networkFromCoinCode = (coinCode) => {
  const text = String(coinCode || "");
  const match = text.match(/\(([^)]+)\)/);

  return clean(match?.[1] || baseTicker(text));
};

const getCachedTokens = async () => {
  const now = Date.now();
  if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) return tokenCache;

  const result = await post("/api/v1/queryCoinList", {
    supportType: "advanced",
    sourceFlag: OMNIBRIDGE_SOURCE_FLAG,
  });
  const tokens = Array.isArray(result?.tokens)
    ? result.tokens
    : Array.isArray(result?.coinList)
      ? result.coinList
      : Array.isArray(result?.coins)
        ? result.coins
      : Array.isArray(result)
        ? result
        : [];

  tokenCache = tokens.map(normalizeToken).filter((token) => token.ticker && token.enabled);
  tokenCacheAt = now;

  return tokenCache;
};

const getTokens = () => handle(getCachedTokens);

const getPairs = () =>
  handle(async () => {
    const tokens = await getCachedTokens();
    const byProviderTicker = new Map(tokens.map((token) => [clean(token.providerTicker), token]));

    return tokens.reduce((map, fromToken) => {
      const unsupported = unsupportedCoinSet(fromToken.raw);
      const fromKey = `${fromToken.ticker}:${fromToken.network}`;

      map[fromKey] = tokens
        .filter((toToken) => {
          if (toToken.providerTicker === fromToken.providerTicker) return false;
          return !unsupported.has(clean(toToken.providerTicker));
        })
        .filter((toToken) => byProviderTicker.has(clean(toToken.providerTicker)))
        .map((toToken) => `${toToken.ticker}:${toToken.network}`);

      return map;
    }, {});
  });

const quotePayload = (payload) => {
  const from = payload.from || {};
  const to = payload.to || {};
  const fromAddress = normalizeWalletAddress(payload.fromAddress || payload.userAddress || "");
  const toAddress = normalizeWalletAddress(payload.toAddress || payload.address || payload.walletAddress || "");
  const userAddress = fromAddress || toAddress;

  return {
    depositCoinCode: omniCurrencyCoinCode(from),
    receiveCoinCode: omniCurrencyCoinCode(to),
    depositCoinAmt: String(payload.amount || "0"),
    fromTokenAddress: omniCurrencyContact(from),
    toTokenAddress: omniCurrencyContact(to),
    fromTokenAmount: decimalToUnits(payload.amount, from.decimals || 18),
    fromTokenChain: String(from.chainId || from.network || ""),
    toTokenChain: String(to.chainId || to.network || ""),
    userAddr: userAddress,
    equipmentNo: deviceNo(userAddress),
    sourceFlag: payload.sourceFlag || OMNIBRIDGE_SOURCE_FLAG,
    slippage: payload.slippage || "0.01",
  };
};

const normalizeQuote = async (quote, payload) => {
  const range = extractAmountRange(quote);
  const amountTo =
    quote.receiveCoinAmt ||
    quote.receiveAmount ||
    (quote.instantRate ? multiplyDecimal(payload.amount, quote.instantRate) : "") ||
    quote.toTokenAmount ||
    quote.receiveTokenAmount ||
    quote.amountOut ||
    quote.dstTokenAmount ||
    "0";
  const estimatedAmount = Number(amountTo);
  const [fromUsd, toUsd] = await Promise.all([
    cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
    cefiProvider.getUsdAmountForCurrency(payload.to, estimatedAmount),
  ]);
  const usd = reconcileUsd(fromUsd, toUsd);

  return {
    estimatedAmount: Number.isFinite(estimatedAmount) ? String(estimatedAmount) : String(amountTo),
    amountFrom: payload.amount,
    amountTo: String(amountTo),
    fromUsd: usd.fromUsd,
    toUsd: usd.toUsd,
    rateId: quote.uuid || quote.id || quote.orderId,
    provider: "omnibridge",
    min: range.min || undefined,
    max: range.max || undefined,
    raw: quote,
  };
};

const getQuote = (payload) =>
  handle(async () => {
    const result = await post("/api/v1/getBaseInfo", quotePayload(payload));
    return normalizeQuote(result?.txData || result, payload);
  });

const getRanges = (payload = {}) =>
  handle(async () => ({
    min: extractAmountRange(payload.from?.raw || payload.from).min || "0",
    max: extractAmountRange(payload.from?.raw || payload.from).max || "",
  }));

const normalizeOrder = (result, payload = {}) => {
  const quote = payload.quote?.raw || payload.quote || {};
  const id =
    rawField(result, ["orderId", "uuid", "id", "orderNo", "orderNumber", "txData.orderId"]) ||
    `omnibridge-${Date.now()}`;
  const txData = walletTxData(result.txData, result.data, result.transaction, quote.txData, result);
  const amountFrom = amountFromResult(result, quote, payload);
  const amountTo = amountToResult(result, quote, payload);
  const depositAddress = rawField(result, [
    "platformAddr",
    "platformAddress",
    "payinAddr",
    "payinAddress",
    "depositAddr",
    "depositAddress",
    "depositAddressDisplay",
    "receiverAddress",
    "fromAddress",
    "depositInfo.address",
    "txData.platformAddr",
    "txData.platformAddress",
    "txData.payinAddr",
    "txData.payinAddress",
    "txData.depositAddr",
  ]);
  const walletPayload = txData || transferPayload({ address: depositAddress, amount: amountFrom, payload });
  const sourceAddress = rawValue(payload.fromAddress, payload.userAddress, payload.sourceWallet?.address);
  const destinationAddress = normalizeWalletAddress(
    rawValue(
      payload.toAddress,
      payload.address,
      payload.walletAddress,
      rawField(result, ["destinationAddr", "toAddress", "receiveAddress"])
    )
  );
  const equipmentNo = rawValue(
    payload.equipmentNo,
    rawField(result, ["equipmentNo"]),
    sourceAddress ? deviceNo(sourceAddress) : ""
  );
  const depositCoinCode = rawField(result, ["depositCoinCode", "fromCoinCode"]);
  const receiveCoinCode = rawField(result, ["receiveCoinCode", "toCoinCode"]);

  return {
    id,
    intentId: id,
    provider: "omnibridge",
    type: "defi",
    status: statusFromOrder(result),
    amountFrom: amountFrom || "0",
    amountTo: amountTo || "0",
    tickerFrom: clean(baseTicker(payload.from?.ticker || depositCoinCode)),
    providerTickerFrom: omniCurrencyCoinCode(payload.from),
    networkFrom: clean(payload.from?.network || payload.from?.chainId || rawField(result, ["fromTokenChain"]) || networkFromCoinCode(depositCoinCode)),
    tickerTo: clean(baseTicker(payload.to?.ticker || receiveCoinCode)),
    providerTickerTo: omniCurrencyCoinCode(payload.to),
    networkTo: clean(payload.to?.network || payload.to?.chainId || rawField(result, ["toTokenChain"]) || networkFromCoinCode(receiveCoinCode)),
    addressFrom: depositAddress,
    addressTo: destinationAddress,
    hashIn: rawField(result, ["depositTxid", "hashIn", "fromHash", "txHashIn"]),
    hashOut: rawField(result, ["receiveTxid", "hashOut", "toHash", "txHashOut"]),
    validUntil: rawField(result, ["validUntil", "expireTime", "expiredAt"]) || rawField(quote, ["validUntil", "expireTime"]),
    approvalType: txData ? "transaction" : walletPayload ? "deposit" : "",
    paramsToSign: walletPayload,
    txData: txData || undefined,
    equipmentNo,
    sourceType: payload.sourceType || rawField(result, ["sourceType"]) || "H5",
    sourceFlag: payload.sourceFlag || rawField(result, ["sourceFlag"]) || OMNIBRIDGE_SOURCE_FLAG,
    raw: result,
  };
};

const createSwap = (payload) =>
  handle(async () => {
    const quote = payload.quote?.raw || payload.quote || {};
    const fromAddress = normalizeWalletAddress(payload.fromAddress || payload.userAddress || "");
    const toAddress = normalizeWalletAddress(payload.toAddress || payload.address || payload.walletAddress || "");
    const quoteData = quotePayload(payload);
    const refundAddress = normalizeWalletAddress(payload.refundAddress || payload.refund_address || fromAddress);

    if (!toAddress) {
      throw {
        status: 400,
        message: "Enter the recipient wallet address.",
      };
    }

    const result = await post("/api/v2/accountExchange", {
      ...quote,
      depositCoinCode: quoteData.depositCoinCode,
      receiveCoinCode: quoteData.receiveCoinCode,
      depositCoinAmt: quoteData.depositCoinAmt,
      receiveCoinAmt:
        quote.receiveCoinAmt ||
        quote.receiveAmount ||
        (quote.instantRate ? multiplyDecimal(payload.amount, quote.instantRate) : undefined),
      destinationAddr: toAddress,
      ...(refundAddress ? { refundAddr: refundAddress } : {}),
      fromTokenAddress: quoteData.fromTokenAddress,
      toTokenAddress: quoteData.toTokenAddress,
      fromTokenAmount: quoteData.fromTokenAmount,
      fromTokenChain: quoteData.fromTokenChain,
      toTokenChain: quoteData.toTokenChain,
      slippage: quoteData.slippage,
      sourceFlag: quoteData.sourceFlag,
      sourceType: payload.sourceType || "H5",
      equipmentNo: quoteData.equipmentNo,
    });

    return cacheOrder(
      normalizeOrder(result, {
        ...payload,
        quote,
        equipmentNo: quoteData.equipmentNo,
        sourceType: payload.sourceType || "H5",
        sourceFlag: quoteData.sourceFlag,
      })
    );
  });

const queryOrderState = async (id, context = {}) => {
  const cached = getCachedOrder(id);
  const sourceAddress = rawValue(
    context.sourceAddress,
    context.fromAddress,
    context.userAddress,
    cached?.sourceWallet?.address
  );
  const equipmentNo = rawValue(
    context.equipmentNo,
    cached?.equipmentNo,
    cached?.raw?.equipmentNo,
    sourceAddress ? deviceNo(sourceAddress) : ""
  );

  if (!equipmentNo) return cached;

  const result = await post("/api/v2/queryOrderState", {
    orderId: id,
    equipmentNo,
    sourceType: context.sourceType || cached?.sourceType || "H5",
    sourceFlag: context.sourceFlag || cached?.sourceFlag || OMNIBRIDGE_SOURCE_FLAG,
  });

  return cacheOrder(
    normalizeOrder(result, {
      ...cached,
      fromAddress: sourceAddress,
      equipmentNo,
      sourceType: context.sourceType || cached?.sourceType || "H5",
      sourceFlag: context.sourceFlag || cached?.sourceFlag || OMNIBRIDGE_SOURCE_FLAG,
    })
  );
};

const getExchange = (id, context = {}) =>
  handle(async () => {
    const cached = getCachedOrder(id);
    let latest = null;

    try {
      latest = await queryOrderState(id, context);
    } catch (err) {
      if (cached) {
        return {
          ...cached,
          stale: true,
          statusMessage: toProviderError("OmniBridge", err).message,
        };
      }

      throw err;
    }

    if (latest) return latest;

    return {
      id: String(id || ""),
      intentId: String(id || ""),
      provider: "omnibridge",
      type: "defi",
      status: "waiting",
      amountFrom: "0",
      amountTo: "0",
      tickerFrom: "",
      tickerTo: "",
      networkFrom: "",
      networkTo: "",
      statusMessage:
        "OmniBridge status polling needs the source wallet address after a backend restart. Using the saved exchange details when available.",
      stale: true,
      raw: {},
    };
  });

const addApproval = (payload) =>
  handle(async () => {
    const orderId = payload.intentId || payload.intent_id || payload.id;
    const depositTxid = payload.signedData || payload.signed_data || payload.depositTxid || payload.txHash;

    if (!orderId || !depositTxid) {
      throw {
        status: 400,
        message: "Order ID and deposit transaction hash are required.",
      };
    }

    const result = await post("/api/v2/modifyTxId", {
      orderId,
      depositTxid: String(depositTxid),
    });
    const cached = getCachedOrder(orderId);

    if (cached) {
      cacheOrder({
        ...cached,
        hashIn: String(depositTxid),
        approvalHash: String(depositTxid),
        status: "confirming",
      });
    }

    return result;
  });

module.exports = {
  getTokens,
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  addApproval,
};
