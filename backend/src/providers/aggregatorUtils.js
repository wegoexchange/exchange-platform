const crypto = require("crypto");

const clean = (value) => String(value || "").trim().toLowerCase();
const cleanUpper = (value) => String(value || "").trim().toUpperCase();
const baseTicker = (value) => clean(value).replace(/\(.+\)$/, "");

const nativeTokenAddress = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

const isNetworkError = (err) => {
  const code = String(err?.code || "").toUpperCase();
  const message = String(err?.message || "").toLowerCase();

  return (
    code === "ENOTFOUND" ||
    code === "EAI_AGAIN" ||
    code === "ECONNABORTED" ||
    code === "ETIMEDOUT" ||
    code === "ECONNRESET" ||
    message.includes("getaddrinfo") ||
    message.includes("timeout") ||
    message.includes("network error")
  );
};

const providerErrorCodeMessages = {
  bridgers: {
    101: "Required provider parameter is missing.",
    102: "Invalid provider parameter.",
    103: "Invalid wallet address.",
    104: "Amount must be a valid number string.",
    105: "The same currency cannot be exchanged.",
    106: "The selected token is not available on Bridgers.",
    107: "The send token does not support exchange on Bridgers.",
    108: "The receive token does not support exchange on Bridgers.",
    109: "The target address does not support this token contract.",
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
  },
  omnibridge: {
    214: "The selected token is not available on OmniBridge for this route.",
  },
};

const providerCodeMessage = (provider, code) => {
  const providerKey = clean(provider);
  const normalizedCode = String(code || "").trim();
  if (!providerKey || !normalizedCode) return "";

  return providerErrorCodeMessages[providerKey]?.[normalizedCode] || "";
};

const problemDetailsMessage = (provider, body = {}) => {
  const type = clean(body?.type || body?.error?.type);
  const title = clean(body?.title || body?.error?.title);
  const detail = String(body?.detail || body?.details || body?.message || "").trim();
  const token = cleanUpper(body?.token);
  const providerName = String(provider || "Provider").trim();
  const isSushi = clean(provider).includes("sushi");

  if (!type && !title) return "";

  if (type.includes("insufficient-balance") || title.includes("insufficient balance")) {
    return `${providerName} says the connected wallet does not have enough ${token || "token balance"} for this swap.`;
  }

  if (type.includes("insufficient-allowance") || title.includes("insufficient allowance")) {
    return `${providerName} needs token allowance before this swap can be created. Approve the token and try again.`;
  }

  if (type.includes("estimate-gas") || title.includes("estimate gas")) {
    return `${providerName} could not estimate gas for this route. Check wallet balance, allowance, and network gas.`;
  }

  if (isSushi && (type.includes("min-output-violation") || title.includes("minimum output violation"))) {
    return `${providerName} route moved beyond the allowed slippage while creating this swap. Refresh the quote and try again.`;
  }

  if (type.includes("invalid-api-key") || title.includes("invalid api key")) {
    return `${providerName} API key is invalid. Check the provider API configuration.`;
  }

  if (type.includes("unauthorized") || title.includes("unauthorized")) {
    return `${providerName} authorization failed. Check API credentials or IP allowlist settings.`;
  }

  if (type.includes("ratelimit-exceeded") || title.includes("ratelimit")) {
    return `Too many ${providerName} requests. Please try again shortly.`;
  }

  if (type.includes("service-unavailable") || title.includes("service unavailable")) {
    return `${providerName} is temporarily unavailable. Please try again shortly.`;
  }

  if (type.includes("server") || type.includes("no-fresh-data") || title.includes("server")) {
    return `${providerName} could not provide fresh route data right now. Refresh the quote or try another pair.`;
  }

  if (type.includes("not-found") || title.includes("not found")) {
    return `${providerName} could not find a route for this pair.`;
  }

  if (type.includes("validation") || title.includes("validation")) {
    const errors = Array.isArray(body?.errors)
      ? body.errors
          .map((error) => [error?.parameter, error?.detail].filter(Boolean).join(": "))
          .filter(Boolean)
          .join("; ")
      : "";

    return errors
      ? `${providerName} rejected the request: ${errors}.`
      : `${providerName} rejected the request validation. Check token, amount, sender, and recipient.`;
  }

  if (isSushi && detail) return detail;

  return "";
};

const friendlyProviderMessage = (message, fallback) => {
  const text = String(message || "").trim();
  const lower = text.toLowerCase();
  const rangeMatch = text.match(/\[\s*([0-9]+(?:\.[0-9]+)?)\s*[,\uFF0C]\s*([0-9]+(?:\.[0-9]+)?)\s*\]/);
  const mentionsRange =
    lower.includes("out of range") ||
    lower.includes("not in range") ||
    (lower.includes("amount") && lower.includes("range")) ||
    /\u8303\u56f4/.test(text);

  if (!text) return fallback;
  if (rangeMatch && mentionsRange) {
    return `Amount must be between ${rangeMatch[1]} and ${rangeMatch[2]}.`;
  }
  if (text.includes("退款地址不合法")) {
    return "The refund address is invalid for the send network.";
  }
  if (lower.includes("required parameter is empty")) {
    return "A required provider parameter is missing. Check the recipient and refund addresses.";
  }
  if (lower.includes("true is required")) {
    return "The provider rejected the order parameters. Check the refund address for the send network.";
  }
  if (text.includes("\u5e01\u79cd\u4e0d\u5b58\u5728") || lower.includes("currency does not exist") || lower.includes("token does not exist")) {
    return "The selected token is not available for this provider route.";
  }

  return text;
};

const providerMessage = (provider, err) => {
  if (isNetworkError(err)) {
    return `${provider} is temporarily unavailable. Please try again shortly.`;
  }

  const responseBody = err?.response?.data || err.details || {};
  const code = responseBody?.resCode ?? responseBody?.code;
  const mappedCodeMessage = providerCodeMessage(provider, code);
  if (mappedCodeMessage) return mappedCodeMessage;

  const problemMessage = problemDetailsMessage(provider, responseBody);
  if (problemMessage) return problemMessage;

  return friendlyProviderMessage(
    responseBody?.resMsgEn ||
    responseBody?.resMsg ||
    responseBody?.message ||
    err.details?.resMsgEn ||
    err.details?.resMsg ||
    err.message ||
    "",
    `${provider} API error`
  );
};

const toProviderError = (provider, err) => ({
  status:
    err.status ||
    err?.response?.status ||
    (isNetworkError(err) ? 503 : 500),
  message: providerMessage(provider, err),
});

const unwrap = (provider, response) => {
  const body = response?.data ?? response;
  const code = String(body?.resCode ?? body?.code ?? "");

  if (code && !["100", "800", "0", "200"].includes(code)) {
    const mappedMessage = providerCodeMessage(provider, code);

    throw {
      status: 400,
      message: friendlyProviderMessage(
        mappedMessage || body?.resMsgEn || body?.resMsg || body?.message,
        `${provider} API error`
      ),
      details: body,
    };
  }

  if (body?.success === false) {
    throw {
      status: 400,
      message: friendlyProviderMessage(body?.error || body?.message, `${provider} API error`),
      details: body,
    };
  }

  return body?.data ?? body?.result ?? body;
};

const decimalToUnits = (amount, decimals = 18) => {
  const [whole = "0", fraction = ""] = String(amount || "0").split(".");
  const scale = 10n ** BigInt(Number(decimals) || 0);
  const fractionUnits = BigInt(fraction.slice(0, decimals).padEnd(decimals, "0") || "0");

  return (BigInt(whole || "0") * scale + fractionUnits).toString();
};

const deviceNo = (address) => {
  const cleaned = String(address || "").replace(/[^a-zA-Z0-9]/g, "");
  if (cleaned.length >= 16) return cleaned.slice(0, 32);

  return crypto
    .createHash("sha256")
    .update(cleaned || "WEGOWALLET")
    .digest("hex")
    .slice(0, 32);
};

const normalizeWalletAddress = (address) => {
  const value = String(address || "").trim();
  return /^0x[a-fA-F0-9]{40}$/.test(value) ? value.toLowerCase() : value;
};

const unitsToDecimal = (units, decimals = 18) => {
  const text = String(units || "");
  const decimalCount = Number(decimals) || 0;

  if (!/^\d+$/.test(text) || decimalCount <= 0) return text || "0";

  const padded = text.padStart(decimalCount + 1, "0");
  const whole = padded.slice(0, -decimalCount) || "0";
  const fraction = padded.slice(-decimalCount).replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole;
};

const multiplyDecimal = (left, right) => {
  const product = Number(left || 0) * Number(right || 0);
  return Number.isFinite(product) && product > 0 ? String(product) : "0";
};

const hasUsdValue = (value) => {
  if (value === "<0.01") return true;
  const number = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(number) && number > 0;
};

const reconcileUsd = (fromUsd, toUsd) => ({
  fromUsd: hasUsdValue(fromUsd) ? fromUsd : toUsd || "0.00",
  toUsd: hasUsdValue(toUsd) ? toUsd : fromUsd || "0.00",
});

const isNativeAddress = (address) =>
  !address ||
  clean(address) === nativeTokenAddress ||
  clean(address) === "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";

const tokenAddress = (currency = {}) =>
  isNativeAddress(currency.contractAddress || currency.providerTicker)
    ? nativeTokenAddress
    : currency.contractAddress || currency.providerTicker;

const tokenKey = (token) => `${clean(token?.ticker)}:${clean(token?.network || token?.ticker)}`;

const pairMapFromTokens = (tokens) =>
  tokens.reduce((map, fromToken) => {
    const fromKey = tokenKey(fromToken);
    map[fromKey] = tokens
      .filter((toToken) => tokenKey(toToken) !== fromKey)
      .map(tokenKey);

    return map;
  }, {});

module.exports = {
  clean,
  cleanUpper,
  baseTicker,
  decimalToUnits,
  deviceNo,
  hasUsdValue,
  isNativeAddress,
  multiplyDecimal,
  nativeTokenAddress,
  normalizeWalletAddress,
  pairMapFromTokens,
  toProviderError,
  tokenAddress,
  tokenKey,
  reconcileUsd,
  unitsToDecimal,
  unwrap,
};
