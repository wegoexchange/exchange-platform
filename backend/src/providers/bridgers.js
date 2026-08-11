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
  multiplyDecimal,
  nativeTokenAddress,
  normalizeWalletAddress,
  pairMapFromTokens,
  reconcileUsd,
  tokenAddress,
  toProviderError,
  unitsToDecimal,
  unwrap,
} = require("./aggregatorUtils");

const BRIDGERS_API_BASE = process.env.BRIDGERS_API_BASE || "https://api.bridgers.xyz";
const BRIDGERS_SOURCE_FLAG = process.env.BRIDGERS_SOURCE_FLAG || "WEGOWALLET";
const BRIDGERS_ORDER_UPDATE_PATH =
  process.env.BRIDGERS_APPROVAL_PATH || "/api/exchangeRecord/updateDataAndStatus";
const BRIDGERS_ORDER_DETAILS_PATH =
  process.env.BRIDGERS_STATUS_PATH || "/api/exchangeRecord/getTransDataById";
const BRIDGERS_ORDER_RECORDS_PATH =
  process.env.BRIDGERS_RECORDS_PATH || "/api/exchangeRecord/getTransData";
const generatedIdPrefix = "bridgers-";
const ERC20_APPROVE_SELECTOR = "0x095ea7b3";

const responseCodeMessages = {
  100: "success",
  101: "Required provider parameter is missing.",
  102: "Invalid provider parameter.",
  103: "Invalid wallet address.",
  104: "Amount must be a valid number string.",
  105: "The same currency cannot be exchanged.",
  106: "Token does not exist.",
  107: "The send token does not support exchange yet.",
  108: "The receive token does not support exchange yet.",
  109: "The target address does not support this coin contract address.",
  110: "The target address does not support this contract address.",
  411: "Insufficient account balance.",
  412: "Bridgers could not quote this route.",
  413: "Bridgers could not create this swap.",
  414: "This order was already updated. Please do not submit it again.",
  415: "Bridgers could not query this order.",
  777: "Too many Bridgers requests. Please try again later.",
  906: "Bridgers system exception.",
  907: "Bridgers rejected this request.",
  908: "Bridgers authorization failed.",
  999: "Bridgers internal service error.",
  1114: "Bridgers does not provide service for the current country or region.",
  1145: "The target address, refund address, or IP is considered risky. Use another address or network.",
  1146: "The XRP address has not activated the token.",
};

const ensureApiBaseConfigured = () => {
  if (!/^https:\/\/api\./i.test(BRIDGERS_API_BASE) && !process.env.BRIDGERS_API_BASE) {
    throw {
      status: 500,
      message: "BRIDGERS_API_BASE must be set to the Bridgers API host supplied by Bridgers.",
    };
  }
};

const api = axios.create({
  baseURL: BRIDGERS_API_BASE,
  headers: { "Content-Type": "application/json" },
  timeout: Number(process.env.BRIDGERS_TIMEOUT_MS || 45000),
});
attachAxiosLogging(api, "bridgers");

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
    console.error("Bridgers Error:", err?.response?.data || err.details || err.message);
    throw toProviderError("Bridgers", err);
  }
};

const unwrapBridgers = (response) => {
  const body = response?.data ?? response;
  const code = String(body?.resCode ?? body?.code ?? "");

  if (code && code !== "100" && code !== "0" && code !== "200") {
    throw {
      status: ["101", "102", "103", "104", "105", "106", "107", "108", "109", "110", "411", "412", "413", "414", "415"].includes(code)
        ? 400
        : 502,
      message:
        responseCodeMessages[code] ||
        body?.resMsgEn ||
        body?.resMsg ||
        body?.message ||
        `Bridgers API error ${code}`,
      details: body,
    };
  }

  return unwrap("Bridgers", response);
};

const post = async (path, payload = {}) => {
  ensureApiBaseConfigured();
  return unwrapBridgers(await api.post(path, payload));
};

const normalizeToken = (token) => {
  const symbol = baseTicker(token.symbol || token.tokenSymbol || token.name);
  const chain = clean(token.chain || token.chainName || token.chainId);
  const address = clean(token.address || token.contractAddress || token.tokenAddress);

  return {
    ticker: symbol,
    network: chain || symbol,
    providerTicker: address && address !== "null" ? address : symbol,
    name: token.name || token.tokenName || symbol.toUpperCase(),
    image: token.logoURI || token.logoUrl || token.icon || token.logo || "",
    enabled: token.available !== false && token.enable !== false,
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: token.chainId || token.chain || token.chainName || token.mainNetwork,
    contractAddress: address && address !== "null" ? address : "",
    decimals: Number(token.decimals || token.precision || 18),
    provider: "bridgers",
    raw: token,
  };
};

const getCachedTokens = async (payload = {}) => {
  const now = Date.now();
  if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) return tokenCache;

  const result = await post("/api/exchangeRecord/getToken", {
    chain: payload.chain || payload.chainId || "",
  });
  const tokens = Array.isArray(result?.tokens)
    ? result.tokens
    : Array.isArray(result)
      ? result
      : [];

  tokenCache = tokens.map(normalizeToken).filter((token) => token.ticker && token.enabled);
  tokenCacheAt = now;

  return tokenCache;
};

const getTokens = (payload = {}) => handle(() => getCachedTokens(payload));

const getPairs = () =>
  handle(async () => {
    const tokens = await getCachedTokens();
    return pairMapFromTokens(tokens);
  });

const bridgersCoinCode = (currency = {}) =>
  cleanUpper(currency.raw?.symbol || currency.raw?.name || currency.ticker);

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

const envList = (...values) =>
  values
    .flatMap((value) => String(value || "").split(","))
    .map((value) => value.trim())
    .filter(Boolean);

const positiveValue = (...values) => {
  for (const value of values) {
    const text = rawValue(value);
    const number = Number(text);

    if (Number.isFinite(number) && number > 0) return text;
  }

  return "";
};

const normalizeOrderStatus = (status) => {
  const value = clean(status);
  const compact = value.replace(/[\s_-]+/g, "");

  if (!value) return "waiting";
  if (
    ["success", "succeeded", "complete", "completed", "finish", "finished", "done"].includes(value) ||
    ["receivecomplete", "refundcomplete"].includes(compact)
  ) {
    return "finished";
  }
  if (["fail", "failed", "error", "expired", "cancel", "cancelled", "canceled", "timeout"].includes(value)) {
    return "failed";
  }
  if (["refund", "refunded"].includes(value) || compact === "refundcomplete") return "refunded";
  if (compact === "waitdepositsendfail") return "failed";
  if (compact === "receivecomplete") return "finished";
  if (
    ["confirm", "confirming", "confirmation", "confirmed"].includes(value) ||
    ["waitconfirm", "alreadyconfirm", "alreadyconfirmed"].includes(compact)
  ) {
    return "confirming";
  }
  if (
    ["exchange", "exchanging", "processing", "process"].includes(value) ||
    ["waitexchange", "waitexchangepush", "waitexchangereturn", "waitexchangereturnsuccess", "error"].includes(compact)
  ) {
    return "exchanging";
  }
  if (
    ["send", "sending", "sent"].includes(value) ||
    ["waitreceivesend", "waitenoughsend", "waitreceiveconfirm", "waitrefundsend", "waitrefundconfirm", "waitsend"].includes(compact)
  ) {
    return "sending";
  }
  if (
    ["wait", "waiting", "pending", "new", "created", "create"].includes(value) ||
    ["waitdepositsend", "waitforinformation"].includes(compact)
  ) {
    return "waiting";
  }

  return value;
};

const statusFromOrder = (order = {}) => {
  const statuses = [
    "detailState",
    "orderState",
    "depositCoinState",
    "status",
    "orderStatus",
    "state",
    "tradeState",
    "tradeStatus",
    "exchangeStatus",
    "txStatus",
    "swapStatus",
  ]
    .map((field) => rawField(order, [field]))
    .filter(Boolean)
    .map(normalizeOrderStatus);

  if (statuses.includes("finished")) return "finished";
  if (statuses.includes("failed")) return "failed";
  if (statuses.includes("refunded")) return "refunded";
  if (statuses.includes("sending")) return "sending";
  if (statuses.includes("exchanging")) return "exchanging";
  if (statuses.includes("confirming")) return "confirming";
  if (rawField(order, ["depositTxid", "hashIn", "fromHash", "txHash", "txid", "transactionHash"])) {
    return "confirming";
  }

  return statuses.find(Boolean) || "waiting";
};

const extractAmountRange = (source = {}) => ({
  min: rawField(source, ["depositMin", "min", "minAmount", "minFrom", "limits.min", "range.min"]),
  max: rawField(source, ["depositMax", "max", "maxAmount", "maxFrom", "limits.max", "range.max"]),
});

const generatedOrderId = () => `bridgers-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;

const orderIdFromResult = (result = {}) =>
  rawField(result, [
    "orderId",
    "order_id",
    "orderNo",
    "orderNumber",
    "uuid",
    "id",
    "swapId",
    "recordId",
    "txData.orderId",
    "txData.order_id",
    "data.orderId",
    "data.order_id",
    "order.orderId",
    "order.order_id",
  ]);

const pruneOrderCache = () => {
  const now = Date.now();

  for (const [id, entry] of orderCache.entries()) {
    if (now - entry.cachedAt > ORDER_CACHE_TTL) orderCache.delete(id);
  }
};

const cacheOrder = (order) => {
  if (!order?.id) return order;

  pruneOrderCache();

  const aliases = Array.from(
    new Set(
      [
        order.id,
        order.intentId,
        order.localId,
        order.providerOrderId,
        orderIdFromResult(order.raw),
        rawField(order, ["raw.txData.orderId", "raw.data.orderId"]),
      ].filter(Boolean)
    )
  );

  aliases.forEach((id) => {
    orderCache.set(String(id), {
      cachedAt: Date.now(),
      order,
    });
  });

  return order;
};

const getCachedOrder = (id) => {
  pruneOrderCache();

  return orderCache.get(String(id || ""))?.order || null;
};

const quotePayload = (payload) => {
  const from = payload.from || {};
  const to = payload.to || {};
  const fromAddress = tokenAddress(from) || nativeTokenAddress;
  const toAddress = tokenAddress(to) || nativeTokenAddress;
  const userAddress = normalizeWalletAddress(
    payload.fromAddress || payload.userAddress || payload.toAddress || payload.address || payload.walletAddress || ""
  );

  return {
    fromTokenAddress: fromAddress,
    toTokenAddress: toAddress,
    fromTokenAmount: decimalToUnits(payload.amount, from.decimals || 18),
    fromTokenChain: String(from.raw?.chain || from.network || from.chainId || ""),
    toTokenChain: String(to.raw?.chain || to.network || to.chainId || ""),
    fromCoinCode: bridgersCoinCode(from),
    toCoinCode: bridgersCoinCode(to),
    userAddr: userAddress,
    equipmentNo: deviceNo(userAddress),
    sourceFlag: payload.sourceFlag || BRIDGERS_SOURCE_FLAG,
    sourceType: payload.sourceType || "H5",
    fixedRateFlag: payload.fixedRateFlag ?? 0,
    slippage: payload.slippage || "0.01",
  };
};

const normalizeQuote = async (quote, payload) => {
  const toDecimals = payload.to?.decimals || 18;
  const range = extractAmountRange(quote);
  const directAmount = positiveValue(
    quote.receiveCoinAmt,
    quote.receiveTokenAmount,
    quote.receiveAmount,
    quote.amountTo,
    quote.toAmount,
    quote.outputAmount,
    quote.estimatedAmount,
    quote.toTokenAmount
  );
  const lotAmount = positiveValue(quote.amountOut, quote.dstTokenAmount, quote.amountOutMin);
  const amountTo =
    directAmount ||
    (lotAmount ? unitsToDecimal(lotAmount, toDecimals) : "") ||
    (quote.instantRate ? multiplyDecimal(payload.amount, quote.instantRate) : "") ||
    "0";
  const estimatedAmount = Number(amountTo);
  const [fromUsd, toUsd] = await Promise.all([
    cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
    cefiProvider.getUsdAmountForCurrency(payload.to, estimatedAmount),
  ]);
  const usd = reconcileUsd(fromUsd, toUsd);
  const amountNumber = Number(payload.amount);
  const minimum = Number(range.min);
  const maximum = Number(range.max);
  const unavailableReason =
    Number.isFinite(minimum) && amountNumber < minimum
      ? `Minimum amount is ${range.min} ${payload.from?.ticker?.toUpperCase() || ""}.`
      : Number.isFinite(maximum) && amountNumber > maximum
        ? `Maximum amount is ${range.max} ${payload.from?.ticker?.toUpperCase() || ""}.`
        : Number.isFinite(estimatedAmount) && estimatedAmount > 0
          ? ""
          : "Bridgers returned no receive amount for this route.";

  if (unavailableReason) {
    return {
      unavailable: true,
      message: unavailableReason,
      estimatedAmount: "",
      amountFrom: payload.amount,
      amountTo: "",
      fromUsd: usd.fromUsd,
      toUsd: "0.00",
      provider: "bridgers",
      min: range.min || undefined,
      max: range.max || undefined,
      raw: quote,
    };
  }

  return {
    estimatedAmount: Number.isFinite(estimatedAmount) ? String(estimatedAmount) : String(amountTo),
    amountFrom: payload.amount,
    amountTo: String(amountTo),
    fromUsd: usd.fromUsd,
    toUsd: usd.toUsd,
    rateId: quote.uuid || quote.id || quote.orderId,
    provider: "bridgers",
    min: range.min || undefined,
    max: range.max || undefined,
    raw: quote,
  };
};

const getQuote = (payload) =>
  handle(async () => {
    const result = await post("/api/sswap/quote", quotePayload(payload));
    return normalizeQuote(result?.txData || result, payload);
  });

const getRanges = (payload = {}) =>
  handle(async () => {
    const probeAmount = String(payload.amount || process.env.DEFI_RANGE_PROBE_AMOUNT || "1");
    const result = await post("/api/sswap/quote", quotePayload({ ...payload, amount: probeAmount }));
    const range = extractAmountRange(result?.txData || result);

    return {
      min: range.min || "0",
      max: range.max || "",
      provider: "bridgers",
    };
  });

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

const isEvmAddress = (value = "") => /^0x[0-9a-fA-F]{40}$/.test(String(value || "").trim());

const evmAddressCallParam = (address = "") =>
  String(address || "").trim().replace(/^0x/i, "").padStart(64, "0");

const uint256CallParam = (value = "0") => {
  const text = String(value || "0").trim();
  const units = /^0x[0-9a-f]+$/i.test(text)
    ? BigInt(text)
    : /^\d+$/.test(text)
      ? BigInt(text)
      : 0n;

  return units.toString(16).padStart(64, "0");
};

const evmChainId = (...values) => {
  const text = String(rawValue(...values) || "").trim().toLowerCase();

  if (/^0x[0-9a-f]+$/i.test(text)) return `0x${BigInt(text).toString(16)}`;
  if (/^\d+$/.test(text)) return `0x${BigInt(text).toString(16)}`;

  return undefined;
};

const isNativeToken = (address = "") => clean(address) === clean(nativeTokenAddress);

const txRecipient = (txData = {}) =>
  rawValue(txData.to, txData.toAddress, txData.contractAddress, txData.contract);

const bridgersStage = (order = {}) => clean(order.raw?.stage);
const isTokenApprovalOrder = (order = {}) => bridgersStage(order) === "token-approval";
const isSwapTransactionOrder = (order = {}) => bridgersStage(order) === "swap-transaction";

const tokenApprovalOrder = (order, payload = {}) => {
  const txData = order?.txData || order?.paramsToSign;
  const token = tokenAddress(payload.from || {});
  const spender = txRecipient(txData);
  const sourceAddress = normalizeWalletAddress(payload.fromAddress || payload.userAddress || payload.sourceAddress || "");
  const amount = rawValue(order.orderPayload?.fromTokenAmount, decimalToUnits(payload.amount, payload.from?.decimals || 18));

  if (
    !txData ||
    !isEvmAddress(token) ||
    !isEvmAddress(spender) ||
    !sourceAddress ||
    isNativeToken(token)
  ) {
    return order;
  }

  const approvalTx = {
    from: sourceAddress,
    to: token,
    data: `${ERC20_APPROVE_SELECTOR}${evmAddressCallParam(spender)}${uint256CallParam(amount)}`,
    value: "0x0",
    chainId: evmChainId(payload.from?.chainId, payload.from?.raw?.chainId),
  };

  return {
    ...order,
    status: "waiting",
    hashIn: "",
    approvalHash: "",
    approvalType: "token-approval",
    paramsToSign: approvalTx,
    txData: approvalTx,
    addressFrom: token,
    statusMessage: "Approve the source token allowance, then submit the Bridgers swap transaction.",
    raw: {
      ...(order.raw || {}),
      stage: "token-approval",
      approvalToken: token,
      approvalSpender: spender,
      approvalAmount: amount,
      pendingSwapOrder: order,
    },
  };
};

const swapTransactionOrder = (cached = {}) => {
  const pendingOrder = cached.raw?.pendingSwapOrder;

  if (!pendingOrder) return cached;

  return cacheOrder({
    ...pendingOrder,
    id: cached.id || pendingOrder.id,
    intentId: cached.intentId || cached.id || pendingOrder.intentId || pendingOrder.id,
    localId: cached.localId || pendingOrder.localId,
    providerOrderId: cached.providerOrderId || pendingOrder.providerOrderId,
    hashIn: "",
    approvalHash: "",
    status: "waiting",
    statusMessage: "Token allowance approved. Submit the Bridgers swap transaction.",
    raw: {
      ...(pendingOrder.raw || {}),
      stage: "swap-transaction",
      tokenApprovalHash: cached.approvalHash || cached.hashIn || "",
      approvalToken: cached.raw?.approvalToken,
      approvalSpender: cached.raw?.approvalSpender,
      approvalAmount: cached.raw?.approvalAmount,
    },
  });
};

const buildOrderPayload = ({ quote = {}, quoteData = {}, payload = {}, hash = "" }) => {
  const fromAddress = normalizeWalletAddress(payload.fromAddress || payload.userAddress || quoteData.userAddr || "");
  const toAddress = normalizeWalletAddress(payload.toAddress || payload.address || payload.walletAddress || "");

  return {
    equipmentNo: quoteData.equipmentNo || deviceNo(fromAddress || toAddress),
    sourceType: payload.sourceType || quoteData.sourceType || "H5",
    sourceFlag: payload.sourceFlag || quoteData.sourceFlag || BRIDGERS_SOURCE_FLAG,
    ...(hash ? { hash } : {}),
    fromTokenAddress: quoteData.fromTokenAddress,
    toTokenAddress: quoteData.toTokenAddress,
    fromAddress,
    toAddress,
    fromTokenChain: quoteData.fromTokenChain,
    toTokenChain: quoteData.toTokenChain,
    fromTokenAmount: quoteData.fromTokenAmount,
    amountOutMin: rawValue(quote.amountOutMin, quote.toTokenAmount, quote.amountOut, quote.receiveTokenAmount),
    fromCoinCode: quoteData.fromCoinCode,
    toCoinCode: quoteData.toCoinCode,
    slippage: quoteData.slippage || payload.slippage || "0.01",
  };
};

const amountFromResult = (source, quote, payload) => {
  const fromLots = rawField(source, ["fromTokenAmount", "depositTokenAmount", "txData.fromTokenAmount"]);

  return (
    rawValue(
      payload.amount,
      payload.amountFrom,
      rawField(source, ["depositCoinAmt", "depositAmount", "amountFrom", "fromAmount", "sendAmount"]),
      rawField(quote, ["depositCoinAmt", "amountFrom", "fromAmount", "sendAmount"])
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
      payload.amountTo,
      quote.instantRate ? multiplyDecimal(payload.amount, quote.instantRate) : ""
    ) ||
    (toLots ? unitsToDecimal(toLots, payload.to?.decimals || 18) : "")
  );
};

const normalizeOrder = (result = {}, payload = {}) => {
  const quote = payload.quote?.raw || payload.quote || {};
  const providerOrderId = orderIdFromResult(result) || payload.providerOrderId || "";
  const localId = payload.localId || (String(payload.id || "").startsWith(generatedIdPrefix) ? payload.id : "");
  const id = providerOrderId || payload.intentId || payload.id || generatedOrderId();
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
  const sourceAddress = normalizeWalletAddress(
    rawValue(
      payload.fromAddress,
      payload.sourceAddress,
      payload.userAddress,
      payload.sourceWallet?.address,
      rawField(result, ["userAddr"])
    )
  );
  const destinationAddress = normalizeWalletAddress(
    rawValue(
      payload.toAddress,
      payload.address,
      payload.walletAddress,
      payload.addressTo,
      rawField(result, ["destinationAddr", "toAddress", "receiveAddress"])
    )
  );
  const equipmentNo = rawValue(
    payload.equipmentNo,
    rawField(result, ["equipmentNo"]),
    sourceAddress ? deviceNo(sourceAddress) : ""
  );
  const fromCoinCode = rawField(result, ["fromCoinCode", "depositCoinCode"]);
  const toCoinCode = rawField(result, ["toCoinCode", "receiveCoinCode"]);
  const approvalHash = rawField(result, [
    "depositTxid",
    "hashIn",
    "fromHash",
    "txHash",
    "txid",
    "transactionHash",
  ]);
  const resultHasStatus =
    approvalHash ||
    rawField(result, [
      "detailState",
      "orderState",
      "depositCoinState",
      "status",
      "orderStatus",
      "state",
      "tradeState",
      "tradeStatus",
      "exchangeStatus",
      "txStatus",
      "swapStatus",
    ]);
  const status = !resultHasStatus && payload.status ? payload.status : statusFromOrder(result);

  return {
    id,
    intentId: id,
    localId,
    providerOrderId,
    provider: "bridgers",
    type: "defi",
    status,
    amountFrom: amountFrom || "0",
    amountTo: amountTo || "0",
    tickerFrom: clean(baseTicker(payload.from?.ticker || payload.tickerFrom || fromCoinCode)),
    providerTickerFrom: bridgersCoinCode(payload.from) || payload.providerTickerFrom || "",
    networkFrom: clean(payload.from?.network || payload.from?.chainId || payload.networkFrom || rawField(result, ["fromTokenChain"])),
    tickerTo: clean(baseTicker(payload.to?.ticker || payload.tickerTo || toCoinCode)),
    providerTickerTo: bridgersCoinCode(payload.to) || payload.providerTickerTo || "",
    networkTo: clean(payload.to?.network || payload.to?.chainId || payload.networkTo || rawField(result, ["toTokenChain"])),
    addressFrom: depositAddress,
    addressTo: destinationAddress,
    hashIn: approvalHash,
    hashOut: rawField(result, ["receiveTxid", "hashOut", "toHash", "txHashOut"]),
    validUntil: rawField(result, ["validUntil", "expireTime", "expiredAt"]) || rawField(quote, ["validUntil", "expireTime"]),
    approvalType: rawField(result, ["approvalType"]) || (txData ? "transaction" : depositAddress ? "deposit" : ""),
    paramsToSign: txData,
    txData: txData || undefined,
    equipmentNo,
    sourceType: payload.sourceType || rawField(result, ["sourceType"]) || "H5",
    sourceFlag: payload.sourceFlag || rawField(result, ["sourceFlag"]) || BRIDGERS_SOURCE_FLAG,
    orderPayload: payload.orderPayload,
    raw: result,
  };
};

const createSwap = (payload) =>
  handle(async () => {
    const quote = payload.quote?.raw || payload.quote || {};
    const quoteData = quotePayload(payload);
    const fromAddress = normalizeWalletAddress(payload.fromAddress || payload.userAddress || "");
    const toAddress = normalizeWalletAddress(payload.toAddress || payload.address || payload.walletAddress || "");
    const orderPayload = buildOrderPayload({ quote, quoteData, payload });

    if (!toAddress) {
      throw {
        status: 400,
        message: "Enter the recipient wallet address.",
      };
    }

    const result = await post("/api/sswap/swap", {
      ...orderPayload,
      ...(fromAddress ? { fromAddress } : {}),
      ...quote,
    });

    const orderContext = {
      ...payload,
      quote,
      localId: payload.id,
      orderPayload,
      equipmentNo: quoteData.equipmentNo,
      sourceType: payload.sourceType || "H5",
      sourceFlag: quoteData.sourceFlag,
    };
    const order = normalizeOrder(result, orderContext);

    return cacheOrder(tokenApprovalOrder(order, orderContext));
  });

const queryOrderState = async (id, context = {}) => {
  const cached = getCachedOrder(id);
  const providerOrderId = rawValue(cached?.providerOrderId, !String(id || "").startsWith(generatedIdPrefix) ? id : "");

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

  if (providerOrderId) {
    const result = await post(BRIDGERS_ORDER_DETAILS_PATH, {
      orderId: providerOrderId,
    });

    return cacheOrder(
      normalizeOrder(result, {
        ...cached,
        localId: cached?.localId || (String(id || "").startsWith(generatedIdPrefix) ? id : ""),
        providerOrderId,
        fromAddress: sourceAddress,
        equipmentNo,
        sourceType: context.sourceType || cached?.sourceType || "H5",
        sourceFlag: context.sourceFlag || cached?.sourceFlag || BRIDGERS_SOURCE_FLAG,
      })
    );
  }

  if (sourceAddress && equipmentNo) {
    const result = await post(BRIDGERS_ORDER_RECORDS_PATH, {
      equipmentNo,
      sourceType: context.sourceType || cached?.sourceType || "H5",
      sourceFlag: context.sourceFlag || cached?.sourceFlag || BRIDGERS_SOURCE_FLAG,
      pageNo: 1,
      pageSize: 10,
      fromAddress: sourceAddress,
    });
    const list = Array.isArray(result?.list) ? result.list : [];
    const hash = rawValue(cached?.hashIn, cached?.approvalHash);
    const match =
      list.find((item) => rawValue(item.orderId) === rawValue(cached?.providerOrderId, id)) ||
      list.find((item) => hash && rawValue(item.hash, item.depositTxid, item.txHash) === hash) ||
      null;

    if (match) {
      return cacheOrder(
        normalizeOrder(match, {
          ...cached,
          localId: cached?.localId || (String(id || "").startsWith(generatedIdPrefix) ? id : ""),
          providerOrderId: orderIdFromResult(match),
          fromAddress: sourceAddress,
          equipmentNo,
          sourceType: context.sourceType || cached?.sourceType || "H5",
          sourceFlag: context.sourceFlag || cached?.sourceFlag || BRIDGERS_SOURCE_FLAG,
        })
      );
    }
  }

  return cached;
};

const getExchange = (id, context = {}) =>
  handle(async () => {
    const cached = getCachedOrder(id);

    if (cached) {
      if (isTokenApprovalOrder(cached) && cached.approvalHash) {
        return swapTransactionOrder(cached);
      }

      if ((isTokenApprovalOrder(cached) || isSwapTransactionOrder(cached)) && !cached.hashIn && !cached.approvalHash) {
        return cached;
      }
    }

    let latest = null;

    try {
      latest = await queryOrderState(id, context);
    } catch (err) {
      if (cached) {
        return {
          ...cached,
          stale: true,
          statusMessage: toProviderError("Bridgers", err).message,
        };
      }

      throw err;
    }

    if (latest) return latest;

    return {
      id: String(id || ""),
      intentId: String(id || ""),
      provider: "bridgers",
      type: "defi",
      status: "waiting",
      amountFrom: "0",
      amountTo: "0",
      tickerFrom: "",
      tickerTo: "",
      networkFrom: "",
      networkTo: "",
      statusMessage:
        "Bridgers status polling is using the locally saved exchange details. Create a fresh exchange if this page was opened after a backend restart.",
      stale: true,
      raw: {},
    };
  });

const addApproval = (payload) =>
  handle(async () => {
    const orderId = payload.intentId || payload.intent_id || payload.id;
    const txHash = rawValue(payload.signedData, payload.signed_data, payload.depositTxid, payload.txHash);

    if (!orderId || !txHash) {
      throw {
        status: 400,
        message: "Order ID and transaction hash are required.",
      };
    }

    const cached = getCachedOrder(orderId);

    if (clean(payload.approvalType) === "token-approval") {
      if (cached && isTokenApprovalOrder(cached)) {
        const approved = cacheOrder({
          ...cached,
          hashIn: String(txHash),
          approvalHash: String(txHash),
          status: "confirming",
          statusMessage: "Token approval submitted. Waiting for the Bridgers swap transaction.",
        });

        return {
          ...swapTransactionOrder(approved),
          accepted: true,
          localOnly: true,
        };
      }

      if (cached && isSwapTransactionOrder(cached)) {
        return {
          ...cached,
          accepted: true,
          localOnly: true,
        };
      }
    }

    const orderPayload = cached?.orderPayload || {};
    const requiredOrderFields = [
      "fromTokenAddress",
      "toTokenAddress",
      "fromAddress",
      "toAddress",
      "fromTokenChain",
      "toTokenChain",
      "fromTokenAmount",
      "amountOutMin",
      "fromCoinCode",
      "toCoinCode",
    ];
    const updated = cacheOrder({
      ...(cached || {
        id: String(orderId),
        intentId: String(orderId),
        provider: "bridgers",
        type: "defi",
        amountFrom: "0",
        amountTo: "0",
        tickerFrom: "",
        tickerTo: "",
        networkFrom: "",
        networkTo: "",
        raw: {},
      }),
      hashIn: String(txHash),
      approvalHash: String(txHash),
      status: "confirming",
    });

    if (requiredOrderFields.some((field) => !rawValue(orderPayload[field]))) {
      return {
        ...updated,
        accepted: true,
        localOnly: true,
        statusMessage:
          "Bridgers accepted the wallet transaction locally, but the saved quote is missing fields required to upload the hash. Create a fresh exchange if status does not update.",
      };
    }

    try {
      const result = await post(BRIDGERS_ORDER_UPDATE_PATH, {
        ...orderPayload,
        hash: String(txHash),
      });
      const providerOrderId = orderIdFromResult(result);
      const nextOrder = cacheOrder({
        ...updated,
        id: updated.id,
        intentId: updated.intentId || updated.id,
        localId: updated.localId || (String(orderId).startsWith(generatedIdPrefix) ? String(orderId) : ""),
        providerOrderId: providerOrderId || updated.providerOrderId,
        raw: {
          ...(updated.raw || {}),
          orderUpdate: result,
        },
      });

      return {
        ...nextOrder,
        accepted: true,
      };
    } catch (err) {
      return {
        ...updated,
        accepted: true,
        stale: true,
        statusMessage: toProviderError("Bridgers", err).message,
      };
    }
  });

const getHealth = () =>
  handle(async () => ({
    provider: "bridgers",
    ok: true,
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
