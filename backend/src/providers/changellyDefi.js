const crypto = require("crypto");
const path = require("path");
const axios = require("axios");
const axiosRetry = require("axios-retry").default;
const cefiProvider = require("./changelly");
const { attachAxiosLogging } = require("../utils/requestLogger");

require("dotenv").config({
  path: path.resolve(__dirname, "../../.env"),
  override: true,
  quiet: true,
});

const OFFICIAL_CHANGELLY_DEFI_API_BASE = "https://defiapi.changelly.com";
const CHANGELLY_DEFI_PROVIDER = "changellydefi";

const normalizeApiBase = (value) => {
  const raw = String(value || OFFICIAL_CHANGELLY_DEFI_API_BASE)
    .trim()
    .replace(/^"|"$/g, "");

  return raw.replace(/\/$/, "");
};

const CHANGELLY_DEFI_API_BASE = normalizeApiBase(process.env.CHANGELLY_DEFI_API_BASE);
const CHANGELLY_DEFI_MODE = (process.env.CHANGELLY_DEFI_MODE || "rest").toLowerCase();
const CHANGELLY_DEFI_TIMEOUT_MS = Number(process.env.CHANGELLY_DEFI_TIMEOUT_MS || 45000);
const CEFI_FALLBACK_ENABLED = process.env.CHANGELLY_DEFI_ENABLE_CEFI_FALLBACK === "true";

const validateBaseUrl = () => {
  let parsed;

  try {
    parsed = new URL(CHANGELLY_DEFI_API_BASE);
  } catch {
    throw {
      status: 500,
      message:
        "Invalid CHANGELLY_DEFI_API_BASE. Use https://defiapi.changelly.com.",
    };
  }

  if (!["http:", "https:"].includes(parsed.protocol) || !parsed.hostname.includes(".")) {
    throw {
      status: 500,
      message:
        "Invalid CHANGELLY_DEFI_API_BASE. Use https://defiapi.changelly.com.",
    };
  }

  if (
    process.env.CHANGELLY_DEFI_ALLOW_CUSTOM_API_BASE !== "true" &&
    parsed.hostname !== new URL(OFFICIAL_CHANGELLY_DEFI_API_BASE).hostname
  ) {
    throw {
      status: 500,
      message:
        "Invalid CHANGELLY_DEFI_API_BASE. Use https://defiapi.changelly.com.",
    };
  }
};

const api = axios.create({
  baseURL: CHANGELLY_DEFI_API_BASE,
  headers: {
    Accept: "application/json",
    "Content-Type": "application/json",
  },
  maxRedirects: 0,
  proxy: false,
  timeout: CHANGELLY_DEFI_TIMEOUT_MS,
});
attachAxiosLogging(api, "changelly-defi");

const isRetryableRequest = (error) => {
  const method = String(error.config?.method || "").toUpperCase();
  const url = String(error.config?.url || "").split("?")[0].replace(/\/$/, "");
  const status = error.response?.status;
  const hasTransportError =
    error.code === "ECONNABORTED" ||
    error.code === "ETIMEDOUT" ||
    error.code === "ENOTFOUND" ||
    error.code === "EAI_AGAIN" ||
    error.code === "ECONNRESET" ||
    !error.response;
  const isApprovalPath = method === "POST" && url.endsWith("/approvals");
  const safePath =
    method === "GET" ||
    (method === "POST" && url.endsWith("/v1/quotes")) ||
    (method === "POST" && url.endsWith("/v1/intents/status")) ||
    (isApprovalPath && hasTransportError);

  return (
    safePath &&
    (hasTransportError ||
      status === 429 ||
      (status >= 500 && status < 600))
  );
};

axiosRetry(api, {
  retries: 3,
  retryDelay: axiosRetry.exponentialDelay,
  retryCondition: isRetryableRequest,
});

let networkCache = null;
let networkCacheAt = 0;
let tokenCache = null;
let tokenCacheAt = 0;
const NETWORK_CACHE_TTL = 30 * 60 * 1000;
const TOKEN_CACHE_TTL = 5 * 60 * 1000;
const intentCache = new Map();
const INTENT_CACHE_TTL = 24 * 60 * 60 * 1000;

const clean = (value) => String(value || "").trim().toLowerCase();
const trimQuotes = (value) => String(value || "").trim().replace(/^"|"$/g, "");
const hasValue = (value) => value !== undefined && value !== null && value !== "";
const normalizeWalletAddress = (address) => String(address || "").trim();
const normalizedDecimals = (value, fallback = undefined) => {
  const candidate = hasValue(value) ? value : fallback;
  const decimals = Number(candidate);
  return Number.isInteger(decimals) && decimals >= 0 ? decimals : fallback;
};

const decimalFromLots = (lots, decimals = 0) => {
  const lotsText = String(lots || "0");
  const decimalCount = Number(decimals) || 0;

  if (!/^\d+$/.test(lotsText) || decimalCount <= 0) return lotsText;

  const padded = lotsText.padStart(decimalCount + 1, "0");
  const whole = padded.slice(0, -decimalCount) || "0";
  const fraction = padded.slice(-decimalCount).replace(/0+$/, "");

  return fraction ? `${whole}.${fraction}` : whole;
};

const decimalToLots = (amount, decimals) => {
  const decimalCount = Number(decimals);

  if (!Number.isInteger(decimalCount) || decimalCount < 0) {
    throw {
      status: 400,
      message: "Token decimals are required for Changelly DeFi quotes.",
    };
  }

  const value = String(amount ?? "").trim();

  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(value)) {
    throw {
      status: 400,
      message: "Amount must be a positive decimal number.",
    };
  }

  const [wholeRaw, fractionRaw = ""] = value.split(".");
  const whole = wholeRaw || "0";
  const fraction = fractionRaw.padEnd(decimalCount, "0").slice(0, decimalCount);
  const extraFraction = fractionRaw.slice(decimalCount);

  if (/[1-9]/.test(extraFraction)) {
    throw {
      status: 400,
      message: `Amount supports up to ${decimalCount} decimal places for this token.`,
    };
  }

  const lots = `${whole}${fraction}`.replace(/^0+/, "") || "0";

  if (lots === "0") {
    throw {
      status: 400,
      message: "Amount is too small for this token.",
    };
  }

  return lots;
};

const stableStringify = (value) => {
  if (value === undefined || value === null) return "";
  if (typeof value !== "object") return JSON.stringify(value);
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(",")}]`;

  return `{${Object.keys(value)
    .sort()
    .filter((key) => value[key] !== undefined)
    .map((key) => `${JSON.stringify(key)}:${stableStringify(value[key])}`)
    .join(",")}}`;
};

const sortedQueryString = (params = {}) => {
  const entries = Object.entries(params)
    .filter(([, value]) => value !== undefined && value !== null && value !== "")
    .sort(([left], [right]) => left.localeCompare(right));

  return entries
    .map(([key, value]) => {
      if (Array.isArray(value)) {
        return value
          .slice()
          .sort()
          .map((item) => `${encodeURIComponent(key)}=${encodeURIComponent(String(item))}`)
          .join("&");
      }

      return `${encodeURIComponent(key)}=${encodeURIComponent(String(value))}`;
    })
    .filter(Boolean)
    .join("&");
};

const sortedParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params)
      .filter(([, value]) => value !== undefined && value !== null && value !== "")
      .sort(([left], [right]) => left.localeCompare(right))
  );

const timestampToMs = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return null;
  if (number >= 1e15) return Math.floor(number / 1000);
  if (number < 1e12) return number * 1000;

  return number;
};

const providerParamBlocklist = new Set([
  "provider",
  "defiprovider",
  "routeprovider",
  "routedprovider",
  "routeadapter",
  "clientip",
]);

const providerRequestParams = (params = {}) =>
  Object.fromEntries(
    Object.entries(params).filter(
      ([key, value]) =>
        value !== undefined &&
        value !== null &&
        value !== "" &&
        !providerParamBlocklist.has(clean(key))
    )
  );

const normalizedRestPath = (path = "", preserveTrailingSlash = false) => {
  const [pathname, query = ""] = String(path || "").split("?");
  const withLeadingSlash = pathname.startsWith("/") ? pathname : `/${pathname}`;
  const normalizedPath =
    preserveTrailingSlash || withLeadingSlash === "/"
      ? withLeadingSlash
      : withLeadingSlash.replace(/\/+$/, "");

  return query ? `${normalizedPath}?${query}` : normalizedPath;
};

const endpointPath = (value, fallback, options = {}) => {
  const { preserveTrailingSlash = false } = options;
  const raw = trimQuotes(value);
  const normalizePath = (path) =>
    preserveTrailingSlash || path === "/" ? path : path.replace(/\/+$/, "");

  if (!raw) return fallback;

  if (/^https?:\/\//i.test(raw)) {
    try {
      const parsed = new URL(raw);
      return parsed.pathname && parsed.pathname !== "/" ? normalizePath(parsed.pathname) : fallback;
    } catch {
      return fallback;
    }
  }

  return normalizePath(raw.startsWith("/") ? raw : `/${raw}`);
};

const appendPath = (...parts) =>
  parts
    .map((part) => String(part || "").replace(/^\/+|\/+$/g, ""))
    .filter(Boolean)
    .join("/")
    .replace(/^/, "/");

const requestPath = (path = "") => {
  if (/^https?:\/\//i.test(path)) {
    return new URL(path).pathname || "/";
  }

  const basePath = new URL(CHANGELLY_DEFI_API_BASE).pathname.replace(/\/$/, "");
  const requestPathname = String(path || "").replace(/^\//, "");
  const combinedPath = [basePath, requestPathname].filter(Boolean).join("/");

  return combinedPath ? `/${combinedPath.replace(/^\/+/, "")}` : "/";
};

const getPrivateKey = () => {
  const key = trimQuotes(process.env.CHANGELLY_DEFI_PRIVATE_KEY);

  if (!key) {
    throw {
      status: 500,
      message: "Missing CHANGELLY_DEFI_PRIVATE_KEY",
    };
  }

  if (key.includes("BEGIN")) {
    return crypto.createPrivateKey(key);
  }

  return crypto.createPrivateKey({
    key: Buffer.from(key, "hex"),
    format: "der",
    type: "pkcs8",
  });
};

const getApiKey = () => {
  if (process.env.CHANGELLY_DEFI_API) {
    return trimQuotes(process.env.CHANGELLY_DEFI_API);
  }

  if (process.env.CHANGELLY_DEFI_PUBLIC_KEY) {
    const publicKeyValue = trimQuotes(process.env.CHANGELLY_DEFI_PUBLIC_KEY);
    const publicKey = publicKeyValue.includes("BEGIN")
      ? crypto.createPublicKey(publicKeyValue).export({
          type: "pkcs1",
          format: "der",
        })
      : Buffer.from(publicKeyValue, "base64");

    return crypto.createHash("sha256").update(publicKey).digest("base64");
  }

  const publicKey = crypto.createPublicKey(getPrivateKey()).export({
    type: "pkcs1",
    format: "der",
  });

  return crypto.createHash("sha256").update(publicKey).digest("base64");
};

const sign = (payload) =>
  crypto.sign("sha256", Buffer.from(payload), getPrivateKey()).toString("base64");

const authHeaders = ({ method, path, query = "", body = "" }) => {
  const canonicalPayload = [
    method.toUpperCase(),
    path,
    query,
    body,
  ].join(":");

  return {
    "x-api-key": getApiKey(),
    "x-api-signature": sign(canonicalPayload),
    "x-api-timestamp": String(Math.floor(Date.now() / 1000)),
    "x-api-nonce": crypto.randomUUID(),
  };
};

const requestJsonRpc = async (method, params = {}) => {
  validateBaseUrl();

  const payload = {
    jsonrpc: "2.0",
    id: `wego-defi-${Date.now()}`,
    method,
    params,
  };
  const body = stableStringify(payload);
  const path = requestPath("");

  const res = await api.post("", body, {
    headers: {
      ...authHeaders({
        method: "POST",
        path,
        body,
      }),
    },
  });

  if (res.data?.error) {
    throw {
      status: 400,
      message: res.data.error.message || "Changelly DeFi API error",
      details: res.data.error,
    };
  }

  return res.data?.result ?? res.data?.data ?? res.data;
};

const apiErrorFromResponse = (data) => {
  const error = data?.error || data?.errors;

  if (!error) {
    if (data?.message || data?.type || data?.code) {
      return {
        code: data?.code || 400,
        message: data?.message || data?.type || "Changelly DeFi API error",
        details: data,
      };
    }

    return null;
  }

  if (Array.isArray(error)) {
    return {
      code: data?.code || 400,
      message:
        error
          .map((item) => item?.message || item?.type || String(item))
          .filter(Boolean)
          .join("; ") || "Changelly DeFi API error",
      details: error,
    };
  }

  return {
    code: error.code || data?.code || 400,
    message: error.message || data?.message || error.type || "Changelly DeFi API error",
    details: error,
  };
};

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

const userSafeErrorMessage = (err, fallback = "Changelly DeFi API error") => {
  if (err?.status === 500 && String(err?.message || "").includes("CHANGELLY_DEFI_API_BASE")) {
    return err.message;
  }

  if (isNetworkError(err)) {
    return "Changelly DeFi is temporarily unreachable. Please try again in a moment.";
  }

  if (err?.response?.status === 401) {
    return "Changelly DeFi authorization failed. Verify the DeFi API base URL, API key, and RSA key pair supplied by Changelly.";
  }

  if (err?.response?.status === 503) {
    return "Changelly DeFi service is temporarily unavailable. Please try again shortly.";
  }

  const responseError = apiErrorFromResponse(err?.response?.data);
  const responseType = clean(
    err?.response?.data?.type ||
      err?.response?.data?.error?.type ||
      responseError?.details?.type
  );
  const responseMessage = clean(
    responseError?.message ||
      err?.response?.data?.message ||
      err?.response?.data?.error?.message
  );
  const requestUrl = String(err?.config?.url || "");

  if (err?.response?.status === 400 && responseMessage.includes("slippage")) {
    return "Changelly DeFi could not process the selected slippage. Refresh the quote and try again.";
  }

  if (requestUrl.includes("/approvals")) {
    if (responseMessage.includes("signed_data")) {
      return responseError?.message || "Changelly DeFi rejected the wallet approval signature.";
    }

    if (err?.response?.status >= 500 || responseMessage.includes("internal")) {
      return "Changelly DeFi could not accept this wallet approval. Refresh the intent and try again.";
    }
  }

  if (requestUrl.includes("/v1/quotes") && (err?.response?.status >= 500 || responseMessage.includes("internal"))) {
    return "Changelly DeFi could not quote this route right now. Refresh the quote or try a different amount.";
  }

  if (err?.response?.status === 422) {
    if (responseMessage.includes("invalid address")) {
      return "Changelly DeFi rejected one of the wallet addresses. Check the source, recipient, and refund addresses.";
    }

    if (responseMessage.includes("invalid balance")) {
      return "Changelly DeFi says the source wallet balance is not valid for this intent. Check the wallet balance and keep extra native currency for gas.";
    }

    if (responseMessage.includes("network or token")) {
      return "Changelly DeFi could not process the selected network or token. Refresh token data and try again.";
    }

    if (responseMessage.includes("only wrapped")) {
      return "Changelly DeFi requires the wrapped source token for this route. Refresh the quote and create the exchange again.";
    }

    if (responseMessage.includes("swap type unsupported")) {
      return "Changelly DeFi does not support this swap type for the selected tokens.";
    }

    if (responseMessage.includes("intent")) {
      return "Changelly DeFi could not process this intent. Refresh the quote and create the exchange again.";
    }
  }

  if (requestUrl.includes("/v1/intents") && responseType === "creation_error") {
    if (responseMessage.includes("provider internal")) {
      return "Changelly could not create this DeFi intent for the current route. Refresh the quote or try a different amount, then create the exchange again.";
    }

    return "The Changelly DeFi quote could not be used to create an intent. Refresh the quote and try again.";
  }

  if (requestUrl.includes("/v1/intents") && (err?.response?.status >= 500 || responseMessage.includes("internal"))) {
    return "Changelly could not create this DeFi intent for the current route. Refresh the quote or try a different amount, then create the exchange again.";
  }

  return (
    responseError?.message ||
    err?.response?.data?.message ||
    err?.response?.data?.error?.message ||
    err?.response?.data?.type ||
    err?.message ||
    fallback
  );
};

const internalRedirectPath = (err) => {
  const status = Number(err?.response?.status);
  const location = err?.response?.headers?.location;

  if (![301, 302, 307, 308].includes(status) || !location) return "";

  try {
    const parsed = new URL(location, CHANGELLY_DEFI_API_BASE);

    if (parsed.hostname !== "defi-api-tony") return "";

    return `${parsed.pathname || "/"}${parsed.search || ""}`;
  } catch {
    return "";
  }
};

const requestRestOnce = async ({ method = "post", path, data, params, preserveTrailingSlash = false }) => {
  validateBaseUrl();

  const url = normalizedRestPath(path, preserveTrailingSlash);
  const upperMethod = method.toUpperCase();
  const normalizedParams = upperMethod === "GET" ? sortedParams(params) : params;
  const query = upperMethod === "GET" ? sortedQueryString(normalizedParams) : "";
  const body = upperMethod === "GET" || !data ? "" : stableStringify(data);
  const signedPath = requestPath(url);

  const res = await api.request({
    method,
    url,
    data: body || undefined,
    params: normalizedParams,
    headers: {
      ...authHeaders({
        method: upperMethod,
        path: signedPath,
        query,
        body,
      }),
    },
  });

  const responseError = apiErrorFromResponse(res.data);
  if (responseError) {
    throw {
      status:
        Number(responseError.code) >= 400 && Number(responseError.code) < 600
          ? Number(responseError.code)
          : 400,
      message: responseError.message,
      details: responseError.details,
    };
  }

  return res.data?.data ?? res.data?.result ?? res.data;
};

const requestRest = async ({ method = "post", path, data, params }) => {
  const preserveTrailingSlash = String(path || "").split("?")[0].endsWith("/");

  try {
    return await requestRestOnce({
      method,
      path,
      data,
      params,
      preserveTrailingSlash,
    });
  } catch (err) {
    const redirectPath = internalRedirectPath(err);

    if (!redirectPath) throw err;

    return requestRestOnce({
      method,
      path: redirectPath,
      data,
      params,
      preserveTrailingSlash: true,
    });
  }
};

const request = async ({ jsonRpcMethod, restMethod = "post", restPath, params = {} }) => {
  if (CHANGELLY_DEFI_MODE === "rest") {
    return requestRest({
      method: restMethod,
      path: restPath,
      data: restMethod.toLowerCase() === "get" ? undefined : params,
      params: restMethod.toLowerCase() === "get" ? params : undefined,
    });
  }

  return requestJsonRpc(jsonRpcMethod, params);
};

const isAlreadySubmittedApprovalError = (err) => {
  const status = Number(err?.response?.status || err?.status);
  const responseError = apiErrorFromResponse(err?.response?.data);
  const message = clean(
    responseError?.message ||
      err?.response?.data?.message ||
      err?.response?.data?.error?.message ||
      err?.message
  );

  return (
    [400, 409, 422].includes(status) &&
    (message.includes("already") || message.includes("duplicate") || message.includes("exist"))
  );
};

const readSolanaShortVec = (bytes, start = 0) => {
  let value = 0;
  let shift = 0;

  for (let index = start; index < bytes.length; index += 1) {
    const byte = bytes[index];
    value |= (byte & 0x7f) << shift;

    if ((byte & 0x80) === 0) {
      return { value, offset: index + 1 };
    }

    shift += 7;
  }

  return null;
};

const solanaSignatureInfo = (transactionHex) => {
  const text = String(transactionHex || "").trim().replace(/^0x/i, "");

  if (!/^[0-9a-f]+$/i.test(text) || text.length < 2) return null;

  const bytes = Buffer.from(text, "hex");
  const signatureCount = readSolanaShortVec(bytes);

  if (!signatureCount) return null;

  const messageOffset = signatureCount.offset + signatureCount.value * 64;
  const headerOffset = bytes[messageOffset] & 0x80 ? messageOffset + 1 : messageOffset;

  if (bytes.length <= headerOffset) return null;

  const signaturesPresent = Array.from({ length: signatureCount.value }, (_, index) => {
    const start = signatureCount.offset + index * 64;
    const end = start + 64;
    return bytes.subarray(start, end).some(Boolean);
  });

  return {
    signatureCount: signatureCount.value,
    numRequiredSignatures: bytes[headerOffset],
    signaturesPresent,
  };
};

const assertUsableSolanaCosignTransaction = (transactionHex) => {
  if (process.env.CHANGELLY_DEFI_VALIDATE_COSIGN_SIGNATURES === "false") return;

  const info = solanaSignatureInfo(transactionHex);

  if (!info) return;

  if (!info.signaturesPresent.some(Boolean)) {
    throw {
      status: 400,
      message: "The wallet did not sign the Solana cosign transaction.",
    };
  }

  if (info.signatureCount > 1 && !info.signaturesPresent[1]) {
    throw {
      status: 400,
      message: "The wallet did not add the required Solana user signature.",
    };
  }
};

const normalizeApprovalSignedData = ({ approvalType, signedData, userAddress }) => {
  if (String(approvalType || "").toLowerCase() !== "cosign") return signedData;

  const address = String(userAddress || "").trim();

  if (signedData && typeof signedData === "object") {
    const transaction =
      signedData.transaction ||
      signedData.signedTransaction ||
      signedData.signed_transaction ||
      signedData.tx;
    const signedAddress =
      signedData.user_address ||
      signedData.userAddress ||
      signedData.sourceAddress ||
      address;

    if (transaction && signedAddress) {
      const normalizedTransaction = String(transaction || "").trim().replace(/^0x/i, "");
      assertUsableSolanaCosignTransaction(normalizedTransaction);

      return {
        transaction: normalizedTransaction,
        user_address: String(signedAddress || "").trim(),
      };
    }

    throw {
      status: 400,
      message: "Solana cosign approval requires a signed transaction and source wallet address.",
    };
  }

  if (!address) {
    throw {
      status: 400,
      message: "Solana cosign approval requires the source wallet address.",
    };
  }

  const normalizedTransaction = String(signedData || "").trim().replace(/^0x/i, "");
  assertUsableSolanaCosignTransaction(normalizedTransaction);

  return {
    transaction: normalizedTransaction,
    user_address: address,
  };
};

const cosignSignedDataFormats = () => {
  const configured = String(
    process.env.CHANGELLY_DEFI_COSIGN_SIGNED_DATA_FORMATS ||
      process.env.CHANGELLY_DEFI_COSIGN_SIGNED_DATA_FORMAT ||
      ""
  )
    .split(",")
    .map((item) => clean(item).replace(/_/g, "-"))
    .filter(Boolean);
  const supported = new Set(["object", "transaction", "json", "base64-json"]);
  const formats = configured.filter((format) => supported.has(format));

  return Array.from(new Set([...formats, "base64-json", "json"]));
};

const approvalSignedDataForFormat = ({ approvalType, signedData, format }) => {
  if (String(approvalType || "").toLowerCase() !== "cosign") return signedData;
  if (!signedData || typeof signedData !== "object") return signedData;

  if (format === "object") return signedData;
  if (format === "json") return JSON.stringify(signedData);
  if (format === "base64-json") {
    return Buffer.from(JSON.stringify(signedData), "utf8").toString("base64");
  }

  return signedData.transaction;
};

const shouldTryNextApprovalFormat = (err) => {
  const status = Number(err?.response?.status || err?.status);
  const responseError = apiErrorFromResponse(err?.response?.data);
  const message = clean(
    responseError?.message ||
      err?.response?.data?.message ||
      err?.response?.data?.error?.message ||
      err?.message
  );
  const type = clean(
    err?.response?.data?.type ||
      err?.response?.data?.error?.type ||
      responseError?.details?.type
  );

  return (
    Boolean(err?.response || status) &&
    ((status >= 500 && status < 600) ||
      message.includes("signed_data") ||
      type.includes("validation"))
  );
};

const acceptedApprovalResult = (result, intentId, approvalType) => ({
  ...(result && typeof result === "object" ? result : {}),
  id: result?.id || intentId,
  intentId: result?.intentId || result?.id || intentId,
  approvalType,
  accepted: true,
  approvalAccepted: true,
});

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("Changelly DeFi Error:", err?.response?.data || err.details || err.message);
    const responseError = apiErrorFromResponse(err?.response?.data);
    const status =
      err.status ||
      err?.response?.status ||
      (responseError?.code >= 400 && responseError?.code < 600 ? responseError.code : 500);

    throw {
      status,
      message: userSafeErrorMessage(err),
    };
  }
};

const fallbackTokens = async () => {
  const currencies = await cefiProvider.getCurrencies();
  return currencies.map((currency) => ({
    ...currency,
    mode: "defi",
    isAvailableFixed: false,
    isAvailableFloat: true,
  }));
};

const normalizeNetwork = (network) => ({
  id: network.id ?? network.network_id ?? network.networkId,
  code: clean(network.code || network.network || network.chain),
  name: network.name || network.code || String(network.id ?? ""),
  supportsOptimizedSwap: Boolean(network.supports_optimized_swap || network.supportsOptimizedSwap),
  supportsCustomTokens: Boolean(network.supports_custom_tokens || network.supportsCustomTokens),
  raw: network,
});

const normalizeNetworkList = (result) => {
  const list = Array.isArray(result)
    ? result
    : Array.isArray(result?.data)
      ? result.data
      : Array.isArray(result?.networks)
        ? result.networks
        : [];

  return list.map(normalizeNetwork).filter((network) => network.id !== undefined);
};

const getCachedNetworks = async () => {
  const now = Date.now();

  if (networkCache && now - networkCacheAt < NETWORK_CACHE_TTL) {
    return networkCache;
  }

  const result = await request({
    jsonRpcMethod: process.env.CHANGELLY_DEFI_NETWORKS_METHOD || "getNetworks",
    restMethod: "get",
    restPath: endpointPath(
      process.env.CHANGELLY_DEFI_NETWORKS_PATH,
      "/v1/networks/",
      { preserveTrailingSlash: true }
    ),
  });

  networkCache = normalizeNetworkList(result);
  networkCacheAt = now;

  return networkCache;
};

const getNetworks = () => handle(() => getCachedNetworks());

const handleTokenList = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("Changelly DeFi Tokens Error:", err?.response?.data || err.details || err.message);

    if (CEFI_FALLBACK_ENABLED) {
      if (process.env.NODE_ENV !== "production") {
        console.warn("Using CeFi currency fallback because Changelly DeFi tokens are unavailable.");
      }

      return fallbackTokens();
    }

    throw {
      status: err.status || err?.response?.status || 500,
      message: userSafeErrorMessage(err),
    };
  }
};

const normalizeToken = (token, networksById = new Map()) => {
  const ticker = clean(token.code || token.symbol || token.ticker || token.coin || token.token);
  const networkId = token.network_id || token.networkId || token.chainId || token.chain;
  const decimals = normalizedDecimals(token.decimals, undefined);
  const knownNetwork = networksById.get(String(networkId));
  const chain =
    clean(token.chain || token.network || token.blockchain || token.protocol) ||
    clean(knownNetwork?.code) ||
    clean(knownNetwork?.name) ||
    clean(networkId) ||
    ticker;
  const contractAddress = token.contract_address || token.contractAddress || token.address || "";

  return {
    ticker,
    network: chain,
    providerTicker: String(token.id || contractAddress || ticker).toLowerCase(),
    name: token.name || token.fullName || ticker.toUpperCase(),
    image: token.logoURI || token.logoUrl || token.image || token.icon || "",
    enabled: token.enabled !== false && token.available !== false && token.is_enabled !== false,
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: networkId,
    contractAddress,
    decimals,
    provider: CHANGELLY_DEFI_PROVIDER,
    raw: token,
  };
};

const normalizeTokenList = (result, networks = []) => {
  const list =
    Array.isArray(result)
      ? result
      : Array.isArray(result?.data)
        ? result.data
      : Array.isArray(result?.tokens)
        ? result.tokens
        : Array.isArray(result?.currencies)
          ? result.currencies
          : Array.isArray(result?.items)
          ? result.items
            : [];

  const networksById = new Map(
    networks.map((network) => [String(network.id), network])
  );

  return list
    .map((token) => normalizeToken(token, networksById))
    .filter((token) => token.ticker && token.enabled);
};

const getCachedTokens = async (payload = {}) => {
  const now = Date.now();

  if (tokenCache && now - tokenCacheAt < TOKEN_CACHE_TTL) {
    return tokenCache;
  }

  const [result, networks] = await Promise.all([
    request({
      jsonRpcMethod: process.env.CHANGELLY_DEFI_TOKENS_METHOD || "getTokens",
      restMethod: "get",
      restPath: endpointPath(
        process.env.CHANGELLY_DEFI_TOKENS_PATH,
        "/v1/tokens/",
        { preserveTrailingSlash: true }
      ),
      params: providerRequestParams(payload),
    }),
    getCachedNetworks().catch(() => []),
  ]);

  tokenCache = normalizeTokenList(result, networks);
  tokenCacheAt = now;

  return tokenCache;
};

const getTokens = (payload = {}) => handleTokenList(() => getCachedTokens(payload));

const getPairs = () =>
  handle(async () => {
    const tokens = await getCachedTokens();
    return tokens.reduce((map, fromToken) => {
      const fromKey = `${fromToken.ticker}:${fromToken.network}`;
      map[fromKey] = tokens
        .filter((toToken) => toToken.providerTicker !== fromToken.providerTicker)
        .map((toToken) => `${toToken.ticker}:${toToken.network}`);
      return map;
    }, {});
  });

const hasUsdValue = (value) => {
  if (value === "<0.01") return true;
  const number = Number(String(value || "").replace(/,/g, ""));
  return Number.isFinite(number) && number > 0;
};

const currencyDecimals = (currency, fallback = 0) =>
  normalizedDecimals(currency?.decimals ?? currency?.raw?.decimals, fallback) ?? 0;

const sideAmountLots = (side = {}, keys = []) =>
  firstPresent(...keys.map((key) => side?.[key]));

const normalizeQuote = async (quote, payload = {}) => {
  const fromDecimals = currencyDecimals(
    payload.from,
    firstPresent(
      quote?.from?.decimals,
      quote?.from?.amount_decimals,
      quote?.from?.amountDecimals
    )
  );
  const toDecimals = currencyDecimals(
    payload.to,
    firstPresent(
      quote?.to?.decimals,
      quote?.to?.amount_decimals,
      quote?.to?.amountDecimals
    )
  );
  const fromLots = sideAmountLots(quote?.from, ["amount_lots", "amount"]);
  const toLots = sideAmountLots(quote?.to, [
    "amount_lots",
    "amount",
    "max_amount_lots",
    "max_amount",
  ]);
  const minToLots = sideAmountLots(quote?.to, ["min_amount_lots", "min_amount"]);
  const maxToLots = sideAmountLots(quote?.to, [
    "max_amount_lots",
    "max_amount",
    "amount_lots",
    "amount",
  ]);
  const lotAmountFrom = hasValue(fromLots)
    ? decimalFromLots(fromLots, fromDecimals)
    : "";
  const lotAmountTo = hasValue(toLots)
    ? decimalFromLots(toLots, toDecimals)
    : "";
  const minAmountTo = hasValue(minToLots)
    ? decimalFromLots(minToLots, toDecimals)
    : "";
  const maxAmountTo = hasValue(maxToLots)
    ? decimalFromLots(maxToLots, toDecimals)
    : "";
  const amountTo =
    lotAmountTo ||
    quote.amountTo ||
    quote.toAmount ||
    quote.outputAmount ||
    quote.receiveAmount ||
    quote.estimatedAmount ||
    "0";

  const nativeFromUsd = quote.fromUsd || quote.fromUsdAmount || quote.amountFromUsd || quote.inputUsd;
  const nativeToUsd = quote.toUsd || quote.toUsdAmount || quote.amountToUsd || quote.outputUsd;
  const [fallbackFromUsd, fallbackToUsd] = await Promise.all([
    hasUsdValue(nativeFromUsd)
      ? Promise.resolve(nativeFromUsd)
      : cefiProvider.getUsdAmountForCurrency(
          payload.from,
          lotAmountFrom || quote.amountFrom || quote.fromAmount || payload.amount
        ),
    hasUsdValue(nativeToUsd)
      ? Promise.resolve(nativeToUsd)
      : cefiProvider.getUsdAmountForCurrency(payload.to, amountTo),
  ]);

  return {
    estimatedAmount: String(amountTo),
    amountFrom: lotAmountFrom || quote.amountFrom || quote.fromAmount || quote.inputAmount || "",
    amountTo,
    minAmountTo,
    maxAmountTo,
    networkFee: quote.networkFee || quote.fee || "0",
    fees: firstNonEmptyObject(quote.fees),
    rate: quote.rate || "",
    fromUsd: fallbackFromUsd || "0.00",
    toUsd: fallbackToUsd || "0.00",
    rateId: quote.id || quote.quote_id || quote.quoteId || quote.intentId,
    provider: CHANGELLY_DEFI_PROVIDER,
    expiresAt: quote.expires_at || quote.expiresAt,
    raw: quote,
  };
};

const wrappedContractAddress = (currency = {}) => {
  const raw = currency.raw || {};
  return raw.wrapped_token_address || raw.wrappedTokenAddress || "";
};

const isEvmAddress = (value) => /^0x[0-9a-fA-F]{40}$/.test(String(value || "").trim());
const sourceRequiresWrappedContract = (currency = {}) => isEvmAddress(wrappedContractAddress(currency));
const booleanFlag = (value) =>
  value === true || ["true", "1", "yes", "on"].includes(clean(value));
const shouldPreferWrappedSource = (payload = {}) =>
  sourceRequiresWrappedContract(payload.from) &&
  (booleanFlag(payload.preferWrappedSource) ||
    booleanFlag(payload.prepareWrappedNative) ||
    process.env.CHANGELLY_DEFI_PREFER_WRAPPED_SOURCE === "true");

const tokenRequest = (currency = {}, options = {}) => {
  const { preferNetworkToken = false, preferWrappedToken = false } = options;
  const raw = currency.raw || {};
  const tokenId = raw.id || currency.providerTicker;
  const networkId = raw.network_id || currency.chainId;
  const primaryContractAddress = raw.contract_address || currency.contractAddress || raw.token;
  const wrappedAddress = wrappedContractAddress(currency);
  const contractAddress = preferWrappedToken
    ? wrappedAddress || primaryContractAddress
    : primaryContractAddress;
  const token = raw.code || currency.ticker || currency.providerTicker;

  if (
    (preferNetworkToken || (preferWrappedToken && wrappedAddress)) &&
    networkId !== undefined &&
    networkId !== null &&
    networkId !== "" &&
    contractAddress
  ) {
    const parsedNetworkId = Number(networkId);

    return {
      network_id: Number.isFinite(parsedNetworkId) ? parsedNetworkId : networkId,
      contract_address: contractAddress,
    };
  }

  if (tokenId && /^\d+$/.test(String(tokenId))) {
    return {
      token_id: Number(tokenId),
    };
  }

  const request = {};

  if (networkId !== undefined && networkId !== null && networkId !== "") {
    const parsedNetworkId = Number(networkId);
    request.network_id = Number.isFinite(parsedNetworkId) ? parsedNetworkId : networkId;
  }

  if (contractAddress) {
    request.contract_address = contractAddress;
  } else if (token) {
    request.token = token;
  }

  return request;
};

const firstPresent = (...values) =>
  values.find((value) => value !== undefined && value !== null && value !== "");

const objectOrEmpty = (value) =>
  value && typeof value === "object" && !Array.isArray(value) ? value : {};

const firstNonEmptyObject = (...values) =>
  values.find(
    (value) =>
      value &&
      typeof value === "object" &&
      !Array.isArray(value) &&
      Object.keys(value).length > 0
  );

const numericIfSafe = (value) => {
  const text = String(value ?? "").trim();
  if (!text) return undefined;

  const parsed = Number(text);
  return Number.isSafeInteger(parsed) ? parsed : text;
};

const nonNumericToken = (...values) =>
  values
    .map((value) => String(value || "").trim())
    .find((value) => value && !/^\d+$/.test(value));

const quoteSide = (quote = {}, side) => {
  const value = quote?.[side];
  return value && typeof value === "object" ? value : {};
};

const quoteUsesWrappedSource = (payload = {}, quote = {}) => {
  const wrappedAddress = wrappedContractAddress(payload.from);
  const sourceContractAddress = firstPresent(
    quoteSide(quote, "from").contract_address,
    quoteSide(quote, "from").contractAddress
  );

  return Boolean(
    wrappedAddress &&
      sourceContractAddress &&
      String(sourceContractAddress).toLowerCase() === String(wrappedAddress).toLowerCase()
  );
};

const intentTokenParts = (currency = {}, quotedSide = {}) => {
  const raw = currency.raw || {};
  const networkId = firstPresent(
    quotedSide.network_id,
    quotedSide.networkId,
    raw.network_id,
    raw.networkId,
    currency.chainId
  );
  const contractAddress = nonNumericToken(
    quotedSide.contract_address,
    quotedSide.contractAddress,
    raw.contract_address,
    currency.contractAddress,
    raw.token
  );
  const token = nonNumericToken(quotedSide.token, raw.code, currency.ticker, currency.providerTicker);
  const tokenId = firstPresent(
    quotedSide.token_id,
    quotedSide.tokenId,
    raw.id,
    currency.providerTicker
  );

  return {
    networkId: numericIfSafe(networkId),
    contractAddress,
    token,
    tokenId: /^\d+$/.test(String(tokenId || "")) ? numericIfSafe(tokenId) : undefined,
  };
};

const prefixedIntentSide = (currency, quotedSide, address) => {
  const { networkId, contractAddress, tokenId } = intentTokenParts(currency, quotedSide);

  if (networkId !== undefined && contractAddress) {
    return {
      address,
      network_id: networkId,
      contract_address: contractAddress,
    };
  }

  return {
    address,
    ...(tokenId !== undefined ? { token_id: tokenId } : tokenRequest(currency)),
  };
};

const tableIntentSide = (currency, quotedSide, address, preferNetworkToken = true) => {
  const { networkId, contractAddress, tokenId } = intentTokenParts(currency, quotedSide);

  if (preferNetworkToken && networkId !== undefined && contractAddress) {
    return {
      address,
      network_id: networkId,
      contract_address: contractAddress,
    };
  }

  if (tokenId !== undefined) {
    return {
      address,
      token_id: tokenId,
    };
  }

  return {
    ...tokenRequest(currency),
    address,
  };
};

const intentAmountLots = (payload = {}, quote = {}) =>
  String(
    firstPresent(
      quoteSide(quote, "from").amount_lots,
      quoteSide(quote, "from").amount,
      quote.fromAmountLots,
      quote.amount_lots,
      quote.amount,
      quoteAmountLots(payload)
    )
  );

const quoteId = (payload = {}, quote = {}) =>
  firstPresent(quote.id, quote.quote_id, quote.quoteId, payload.quote?.rateId, payload.rateId);

const quoteExpired = (quote = {}) => {
  const expiresAt = timestampToMs(firstPresent(quote.expires_at, quote.expiresAt));
  return expiresAt !== null && expiresAt <= Date.now();
};

const solanaNetworkIds = () =>
  new Set(
    String(process.env.CHANGELLY_DEFI_SOLANA_NETWORK_IDS || "4,173")
      .split(",")
      .map((value) => Number(value.trim()))
      .filter(Number.isFinite)
  );

const isSolanaIntentSource = (currency = {}, quotedSide = {}) => {
  const raw = currency.raw || {};
  const { networkId, contractAddress, token } = intentTokenParts(currency, quotedSide);
  const text = [
    currency.ticker,
    currency.network,
    currency.chain,
    currency.chainName,
    currency.providerTicker,
    raw.ticker,
    raw.network,
    raw.chain,
    raw.blockchain,
    raw.symbol,
    contractAddress,
    token,
  ]
    .map(clean)
    .filter(Boolean)
    .join(" ");

  return (
    /\b(sol|wsol|solana)\b/.test(text) ||
    text.includes("so11111111111111111111111111111111111111112") ||
    solanaNetworkIds().has(Number(networkId))
  );
};

const createIntentParams = ({
  payload,
  quote,
  fromAddress,
  toAddress,
  refundAddress,
  shape,
}) => {
  const fromQuote = quoteSide(quote, "from");
  const toQuote = quoteSide(quote, "to");
  const sourcePublicKey =
    payload.publicKey ||
    payload.userSourcePublicKey ||
    (isSolanaIntentSource(payload.from, fromQuote) ? fromAddress : "");

  if (shape === "minimal") {
    const params = {
      quote_id: quoteId(payload, quote),
      from: {
        address: fromAddress,
        refund_address: refundAddress,
      },
      to: {
        address: toAddress,
      },
    };

    if (sourcePublicKey) {
      params.from.public_key = sourcePublicKey;
    }

    return params;
  }

  const baseQuotePayload = quotePayload(payload);
  const params = {
    amount: intentAmountLots(payload, quote),
    quote_id: quoteId(payload, quote),
    refund_address: refundAddress,
    slippage_bps: String(firstPresent(quote.slippage_bps, quote.slippageBps, baseQuotePayload.slippage_bps)),
  };

  if (shape === "prefixed") {
    params.from = prefixedIntentSide(payload.from, fromQuote, fromAddress);
    params.to = prefixedIntentSide(payload.to, toQuote, toAddress);
  } else if (shape === "network-token") {
    params.from = tableIntentSide(payload.from, fromQuote, fromAddress, true);
    params.to = tableIntentSide(payload.to, toQuote, toAddress, true);
  } else {
    params.from = tableIntentSide(payload.from, fromQuote, fromAddress, false);
    params.to = tableIntentSide(payload.to, toQuote, toAddress, false);
  }

  if (sourcePublicKey) {
    params.from.public_key = sourcePublicKey;
  }

  if (refundAddress) {
    params.from.refund_address = refundAddress;
  }

  return params;
};

const intentErrorText = (err) =>
  clean(
    apiErrorFromResponse(err?.response?.data)?.message ||
      err?.response?.data?.message ||
      err?.response?.data?.error?.message ||
      err?.response?.data?.type ||
      err?.message
  );

const shouldTryNextIntentShape = (err) => {
  const status = Number(err?.response?.status || err?.status);
  const text = intentErrorText(err);

  if (status === 401 || status === 403 || isNetworkError(err)) return false;
  if (text.includes("invalid balance")) return false;

  return (
    status === 400 ||
    status === 422 ||
    (status >= 500 && text.includes("provider internal")) ||
    text.includes("network or token") ||
    text.includes("intent") ||
    text.includes("creation") ||
    text.includes("invalid value")
  );
};

const preferredIntentError = (errors = []) => {
  const messageFor = (err) => intentErrorText(err) || clean(err?.message);

  return (
    errors.find((err) => messageFor(err).includes("incomplete solana cosign")) ||
    errors.find((err) => {
      const message = messageFor(err);
      return (
        Number(err?.response?.status || err?.status) === 422 &&
        !message.includes("body.from.address")
      );
    }) ||
    errors.find((err) => {
      const message = messageFor(err);
      return (
        Number(err?.response?.status || err?.status) === 400 &&
        !message.includes("body.from.address")
      );
    }) ||
    errors[errors.length - 1]
  );
};

const intentShapeOrder = () => {
  const configured = String(process.env.CHANGELLY_DEFI_INTENT_SHAPES || "")
    .split(",")
    .map((shape) => shape.trim())
    .filter(Boolean);
  const supported = ["minimal", "network-token", "token-id", "prefixed"];
  const ordered = configured.filter((shape) => supported.includes(shape));

  return ordered.length ? ordered : ["minimal"];
};

const shouldTryNextStatusRequest = (err) => {
  const status = Number(err?.response?.status || err?.status);
  const text = intentErrorText(err);

  if (status === 401 || status === 403) return false;

  return (
    status === 400 ||
    status === 404 ||
    status === 405 ||
    isNetworkError(err) ||
    text.includes("method") ||
    text.includes("not found") ||
    text.includes("invalid request")
  );
};

const slippageBps = (value) => {
  if (value === undefined || value === null || value === "") return "50";
  const number = Number(value);

  if (!Number.isFinite(number)) return "50";
  if (number > 0 && number < 1) return String(Math.round(number * 10000));

  return String(Math.round(number));
};

const CHANGELLY_DEFI_CONFIGURATION_MESSAGE =
  "Changelly DeFi is not enabled for this API key or route. Try OmniBridge, Bridgers, or contact Changelly to enable DeFi execution for this pair.";

const quoteUnavailableMessage = (message) => {
  const text = String(message || "").trim().toLowerCase();

  if (
    !text ||
    text === "quote creation error" ||
    text === "creation_error" ||
    text.includes("body.amount invalid value")
  ) {
    return "This DeFi route is not available for the selected amount. Try another token pair or amount.";
  }

  if (text.includes("internal server") || text.includes("internal_error") || text.includes("provider internal")) {
    return "Changelly DeFi could not quote this route right now. Refresh the quote or try a different amount.";
  }

  if (text.includes("only wrapped")) {
    return "Changelly DeFi requires the wrapped source token for this route. Refresh the quote and try again.";
  }

  if (text.includes("configuration") || text.includes("creation_error")) {
    return CHANGELLY_DEFI_CONFIGURATION_MESSAGE;
  }

  if (text.includes("refund_address") && text.includes("required")) {
    return "Changelly DeFi needs wallet addresses before this quote can be finalized.";
  }

  if (text.includes("body.from") && text.includes("address") && text.includes("required")) {
    return "Changelly DeFi needs the source wallet address before this quote can be finalized.";
  }

  if (text.includes("body.to") && text.includes("address") && text.includes("required")) {
    return "Changelly DeFi needs the recipient wallet address before this quote can be finalized.";
  }

  return message;
};

const isBlockedPairQuoteMessage = (message) => {
  const text = String(message || "").toLowerCase();

  return (
    text.includes("requested pair could not be processed") ||
    text.includes("swap type unsupported") ||
    text.includes("does not support this swap type") ||
    text.includes("does not currently support")
  );
};

const quoteAmountLots = (payload = {}) => {
  const amount = payload.amount || payload.fromAmount || "0";
  const decimals = normalizedDecimals(payload.from?.decimals ?? payload.from?.raw?.decimals);

  return decimalToLots(amount, decimals);
};

const quoteAmountParam = (payload = {}) => quoteAmountLots(payload);

const usdNumber = (value) => {
  const text = String(value || "").trim();
  if (text === "<0.01") return 0.005;

  const number = Number(text.replace(/[$,\s]/g, ""));
  return Number.isFinite(number) && number > 0 ? number : 0;
};

const formatTokenAmount = (value) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return "";

  const decimals = number >= 1 ? 6 : 10;
  return number
    .toFixed(decimals)
    .replace(/\.?0+$/, "");
};

const indicativeQuoteFallback = async (payload = {}, message = "") => {
  if (!payload.indicativeQuote) return null;

  const [fromUsd, toUnitUsd] = await Promise.all([
    cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount),
    cefiProvider.getUsdAmountForCurrency(payload.to, "1"),
  ]);
  const fromUsdNumber = usdNumber(fromUsd);
  const toUnitUsdNumber = usdNumber(toUnitUsd);
  const amountTo =
    fromUsdNumber > 0 && toUnitUsdNumber > 0
      ? formatTokenAmount(fromUsdNumber / toUnitUsdNumber)
      : "";

  if (!amountTo) return null;

  return {
    estimatedAmount: amountTo,
    amountFrom: String(payload.amount || ""),
    amountTo,
    fromUsd,
    toUsd: fromUsd,
    provider: CHANGELLY_DEFI_PROVIDER,
    raw: {
      indicative: true,
      unavailableReason: message,
    },
  };
};

const sourceRefundAddress = (payload = {}) =>
  normalizeWalletAddress(
    firstPresent(
      payload.refundAddress,
      payload.refund_address,
      payload.fromAddress,
      payload.userAddress,
      payload.sourceAddress,
      payload.from_address,
      payload.publicKey,
      payload.userSourcePublicKey
    ) || ""
  );

const sourceQuoteAddress = (payload = {}) =>
  normalizeWalletAddress(
    firstPresent(
      payload.fromAddress,
      payload.userAddress,
      payload.sourceAddress,
      payload.from_address,
      payload.publicKey,
      payload.userSourcePublicKey,
      payload.refundAddress,
      payload.refund_address
    ) || ""
  );

const destinationQuoteAddress = (payload = {}) =>
  normalizeWalletAddress(
    firstPresent(
      payload.toAddress,
      payload.address,
      payload.walletAddress,
      payload.to_address,
      payload.destinationAddress
    ) || ""
  );

const quoteSourcePublicKey = (payload = {}, sourceAddress = "") =>
  firstPresent(
    payload.publicKey,
    payload.userSourcePublicKey,
    isSolanaIntentSource(payload.from) ? sourceAddress : ""
  );

const quotePayload = (payload, options = {}) => {
  const {
    includeWalletAddresses = false,
    includeSourcePublicKey = true,
    preferNetworkToken = false,
    preferWrappedSource = false,
  } = options;
  const from = tokenRequest(payload.from, {
    preferNetworkToken,
    preferWrappedToken: preferWrappedSource,
  });
  const to = tokenRequest(payload.to, { preferNetworkToken });

  if (includeWalletAddresses) {
    const sourceAddress = sourceQuoteAddress(payload);
    const destinationAddress = destinationQuoteAddress(payload);
    const refundAddress = sourceRefundAddress(payload);
    const sourcePublicKey = quoteSourcePublicKey(payload, sourceAddress);

    if (sourceAddress) {
      from.address = sourceAddress;
    }

    if (refundAddress) {
      from.refund_address = refundAddress;
    }

    if (includeSourcePublicKey && sourcePublicKey) {
      from.public_key = sourcePublicKey;
    }

    if (destinationAddress) {
      to.address = destinationAddress;
    }
  }

  return {
    from,
    to,
    amount: quoteAmountParam(payload),
    slippage_bps: slippageBps(payload.slippage),
  };
};

const requestQuote = (payload, options = {}) =>
  request({
    jsonRpcMethod: process.env.CHANGELLY_DEFI_QUOTE_METHOD || "getQuote",
    restMethod: "post",
    restPath: endpointPath(
      process.env.CHANGELLY_DEFI_QUOTE_PATH,
      "/v1/quotes/",
      { preserveTrailingSlash: true }
    ),
    params: quotePayload(payload, options),
  });

const requestQuoteWithWalletRetry = async (payload, options = {}) => {
  try {
    return await requestQuote(payload, options);
  } catch (err) {
    if (!options.includeWalletAddresses && shouldRetryQuoteWithWalletAddresses(err, payload)) {
      return requestQuote(payload, {
        ...options,
        includeWalletAddresses: true,
      });
    }

    throw err;
  }
};

const quoteErrorText = (err) =>
  clean(
    apiErrorFromResponse(err?.response?.data)?.message ||
      err?.response?.data?.message ||
      err?.response?.data?.error?.message ||
      err?.response?.data?.type ||
      err?.message
  );

const shouldRetryQuoteShape = (err) => {
  const status = Number(err?.response?.status || err?.status);
  const text = quoteErrorText(err);

  return (
    status === 400 ||
    status === 422 ||
    text.includes("configuration") ||
    text.includes("creation_error") ||
    text.includes("invalid") ||
    text.includes("required")
  );
};

const shouldRetryQuoteWithWalletAddresses = (err, payload = {}) => {
  const text = quoteErrorText(err);

  if (!sourceQuoteAddress(payload) || !destinationQuoteAddress(payload)) {
    return false;
  }

  return (
    (text.includes("refund_address") && text.includes("required")) ||
    (text.includes("body.from") && text.includes("address") && text.includes("required")) ||
    (text.includes("body.to") && text.includes("address") && text.includes("required"))
  );
};

const preferredQuoteError = (errors = []) => {
  if (!errors.length) return null;

  return (
    errors.find((err) => {
      const text = quoteErrorText(err);
      return text.includes("configuration") || text.includes("creation_error");
    }) ||
    errors.find((err) => {
      const text = quoteErrorText(err);
      return !(
        text.includes("required") ||
        text.includes("token_id") ||
        text.includes("address")
      );
    }) ||
    errors[errors.length - 1]
  );
};

const getQuote = (payload) =>
  handle(async () => {
    let result;
    let quoteError;
    const quoteErrors = [];
    const preferWrappedSource = shouldPreferWrappedSource(payload);
    const quoteOptions = [
      {
        ...(preferWrappedSource ? { preferWrappedSource: true } : {}),
      },
      {
        preferNetworkToken: true,
        ...(preferWrappedSource ? { preferWrappedSource: true } : {}),
      },
    ];
    let triedWalletAddressQuote = false;

    for (let index = 0; index < quoteOptions.length; index += 1) {
      const options = quoteOptions[index];

      try {
        result = await requestQuote(payload, options);
        quoteError = null;
        break;
      } catch (err) {
        quoteError = err;
        quoteErrors.push(err);

        if (!shouldRetryQuoteShape(err)) {
          break;
        }

        if (
          !triedWalletAddressQuote &&
          shouldRetryQuoteWithWalletAddresses(err, payload)
        ) {
          triedWalletAddressQuote = true;
          quoteOptions.push({
            includeWalletAddresses: true,
            ...(preferWrappedSource ? { preferWrappedSource: true } : {}),
          });
        }
      }
    }

    if (quoteError) {
      const finalQuoteError = preferredQuoteError(quoteErrors) || quoteError;
      const message = userSafeErrorMessage(finalQuoteError, "This DeFi route is not available.");
      const indicativeQuote = await indicativeQuoteFallback(payload, message);

      if (indicativeQuote) {
        return indicativeQuote;
      }

      const fromUsd = await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount);

      return {
        unavailable: true,
        message: quoteUnavailableMessage(message),
        blockPair: isBlockedPairQuoteMessage(message),
        estimatedAmount: "",
        amountFrom: String(payload.amount || ""),
        amountTo: "",
        fromUsd,
        toUsd: "0.00",
        provider: CHANGELLY_DEFI_PROVIDER,
      };
    }

    return normalizeQuote(result?.quote || result, payload);
  });

const getRanges = () =>
  handle(async () => ({
    min: "0",
    max: "",
  }));

const normalizeStatus = (status) => {
  const value = clean(status);

  if (value === "created") return "waiting";
  if (value === "approved" || value === "verified" || value === "deposited") return "confirming";
  if (value === "finished") return "finished";
  if (value === "failed" || value === "expired" || value === "refunded") return value;

  return value || "waiting";
};

const intentStatusMessage = ({ intent = {}, payload = {}, status }) => {
  const providerMessage = firstPresent(
    intent.status_message,
    intent.statusMessage,
    intent.error_message,
    intent.errorMessage,
    intent.message,
    payload.statusMessage
  );

  if (providerMessage) return String(providerMessage);

  const metadata = intent.swap_metadata || intent.swapMetadata || {};
  const from = objectOrEmpty(intent.from);
  const to = objectOrEmpty(intent.to);
  const refund = objectOrEmpty(intent.refund);

  if (status === "refunded") {
    return "Changelly DeFi refunded this exchange. Check the source wallet for the returned funds.";
  }

  if (status === "expired") {
    return "Changelly DeFi expired this exchange before it could complete. Create a new exchange with a fresh quote.";
  }

  if (status !== "failed") return "";

  const hasDepositOrRefund =
    hasValue(from.tx) ||
    hasValue(from.tx_at) ||
    hasValue(to.tx) ||
    hasValue(to.tx_at) ||
    hasValue(refund.tx) ||
    hasValue(refund.tx_at) ||
    hasValue(metadata.proxy_address) ||
    hasValue(metadata.proxyAddress) ||
    hasValue(metadata.user_deposit_tx) ||
    hasValue(metadata.userDepositTx) ||
    hasValue(metadata.fulfill_tx) ||
    hasValue(metadata.fulfillTx) ||
    hasValue(metadata.refund_tx) ||
    hasValue(metadata.refundTx);
  const hasSubmittedApproval =
    hasValue(payload.approvalHash) ||
    hasValue(payload.txHash) ||
    hasValue(payload.hashIn) ||
    hasValue(payload.approvalAccepted) ||
    hasValue(payload.accepted);

  if (!hasDepositOrRefund) {
    return hasSubmittedApproval
      ? "Changelly DeFi accepted the wallet approval but did not create a deposit transaction for this intent. Create a new exchange with a fresh quote."
      : "Changelly DeFi failed this intent before creating a deposit transaction. Create a new exchange with a fresh quote.";
  }

  if (hasValue(refund.tx) || hasValue(metadata.refund_tx) || hasValue(metadata.refundTx)) {
    return "Changelly DeFi refunded this exchange. Check the source wallet for the returned funds.";
  }

  return "Changelly DeFi failed this exchange after it was submitted. Create a new exchange with a fresh quote.";
};

const pruneIntentCache = () => {
  const now = Date.now();

  for (const [id, entry] of intentCache.entries()) {
    if (!entry?.storedAt || now - entry.storedAt > INTENT_CACHE_TTL) {
      intentCache.delete(id);
    }
  }
};

const cacheIntent = (intent) => {
  const id = intent?.intentId || intent?.id;
  if (!id) return intent;

  pruneIntentCache();
  intentCache.set(String(id), {
    storedAt: Date.now(),
    data: intent,
  });

  return intent;
};

const cachedIntent = (id) => {
  pruneIntentCache();
  return intentCache.get(String(id))?.data || null;
};

const mergeIntentSnapshot = (fresh, cached) => {
  if (!cached) return fresh;

  const merged = {
    ...cached,
    ...fresh,
  };

  for (const [key, value] of Object.entries(cached)) {
    if (!hasValue(fresh?.[key]) && hasValue(value)) {
      merged[key] = value;
    }
  }

  merged.raw = fresh?.raw || cached.raw;

  return merged;
};

const sideDecimals = (payload = {}, rawQuoteSide = {}, side) => {
  const decimals = Number(
    firstPresent(
      payload?.[side]?.decimals,
      payload?.[side]?.raw?.decimals,
      payload?.[`${side}Decimals`],
      rawQuoteSide.decimals,
      rawQuoteSide.amount_decimals,
      rawQuoteSide.amountDecimals
    )
  );

  return Number.isFinite(decimals) && decimals >= 0 ? decimals : null;
};

const decimalFromSideLots = (lots, decimals) => {
  if (!hasValue(lots) || decimals === null) return "";

  return decimalFromLots(String(lots), decimals);
};

const normalizeIntent = (intent = {}, payload = {}) => {
  const rawQuote =
    firstNonEmptyObject(
      intent.quote,
      intent.applied_quote,
      intent.appliedQuote,
      payload.quote?.raw,
      payload.quote
    ) || {};
  const from = objectOrEmpty(intent.from);
  const to = objectOrEmpty(intent.to);
  const refund = objectOrEmpty(intent.refund);
  const metadata = objectOrEmpty(intent.swap_metadata || intent.swapMetadata);
  const id =
    intent.intent_id ||
    intent.intentId ||
    intent.id ||
    rawQuote.intent_id ||
    rawQuote.id ||
    payload.intentId ||
    payload.id;
  const fromQuote = {
    ...quoteSide(rawQuote, "from"),
    ...from,
  };
  const toQuote = {
    ...quoteSide(rawQuote, "to"),
    ...to,
  };
  const fromDecimals = sideDecimals(payload, fromQuote, "from");
  const toDecimals = sideDecimals(payload, toQuote, "to");
  const fromLots = firstPresent(
    fromQuote.amount_lots,
    fromQuote.amount,
    intent.from_amount_lots,
    intent.from_amount,
    intent.fromAmount
  );
  const toLots = firstPresent(
    toQuote.amount_lots,
    toQuote.amount,
    toQuote.amount_expected_lots,
    toQuote.amount_expected,
    toQuote.amountExpectedLots,
    toQuote.amountExpected,
    toQuote.max_amount_lots,
    toQuote.max_amount,
    toQuote.maxAmountLots,
    toQuote.maxAmount,
    toQuote.min_amount_lots,
    toQuote.min_amount,
    toQuote.minAmountLots,
    toQuote.minAmount,
    intent.to_amount_lots,
    intent.to_amount,
    intent.to_max_amount_lots,
    intent.to_max_amount,
    intent.to_min_amount_lots,
    intent.to_min_amount
  );
  const validUntil = firstPresent(
    intent.expires_at,
    intent.expiresAt,
    intent.deadline_at,
    intent.deadlineAt,
    intent.deadline_secs,
    payload.validUntil
  );
  const status = normalizeStatus(intent.status || payload.status || "created");

  return {
    id,
    intentId: id,
    status,
    statusMessage: intentStatusMessage({ intent, payload, status }),
    approvalType: intent.approval_type || intent.approvalType || intent.approval_mechanism,
    approveTo: intent.approve_to || intent.approveTo,
    paramsToSign: intent.params_to_sign || intent.paramsToSign,
    quote: rawQuote,
    fees: firstNonEmptyObject(intent.fees, rawQuote.fees, payload.fees),
    deadlineAt: validUntil,
    type: "defi",
    tickerFrom: clean(payload.from?.ticker || payload.tickerFrom || intent.from_token || fromQuote.token || fromQuote.token_id || intent.from_token_id),
    networkFrom: clean(payload.from?.network || payload.networkFrom || fromQuote.network || fromQuote.network_id || intent.from_network_id),
    tickerTo: clean(payload.to?.ticker || payload.tickerTo || intent.to_token || toQuote.token || toQuote.token_id || intent.to_token_id),
    networkTo: clean(payload.to?.network || payload.networkTo || toQuote.network || toQuote.network_id || intent.to_network_id),
    amountFrom: String(
      firstPresent(
        payload.amount,
        payload.amountFrom,
        rawQuote.amountFrom,
        rawQuote.fromAmount,
        decimalFromSideLots(fromLots, fromDecimals),
        intent.from_amount,
        ""
      )
    ),
    amountTo: String(
      firstPresent(
        rawQuote.amountTo,
        rawQuote.toAmount,
        decimalFromSideLots(toLots, toDecimals),
        payload.quote?.amountTo,
        payload.amountTo,
        intent.to_max_amount,
        intent.to_min_amount,
        ""
      )
    ),
    addressFrom:
      metadata.proxy_address ||
      intent.params_to_sign?.resolver_deposit_address ||
      intent.paramsToSign?.resolver_deposit_address ||
      intent.approve_to ||
      intent.approveTo ||
      payload.addressFrom ||
      "",
    addressTo: normalizeWalletAddress(to.address || payload.toAddress || payload.addressTo || payload.address || payload.walletAddress || ""),
    refundAddress: normalizeWalletAddress(refund.address || from.refund_address || payload.refundAddress || payload.refund_address || ""),
    validUntil: validUntil || "",
    hashIn: from.tx || metadata.user_deposit_tx || metadata.userDepositTx || payload.hashIn,
    hashOut: to.tx || metadata.fulfill_tx || metadata.fulfillTx || metadata.swap_tx || metadata.swapTx || payload.hashOut,
    refundHash: refund.tx || metadata.refund_tx || metadata.refundTx,
    refundAt: refund.tx_at || refund.txAt,
    createdAt:
      intent.created_at ||
      intent.createdAt ||
      intent.intent_created_at ||
      metadata.created_at ||
      metadata.createdAt ||
      payload.createdAt,
    completedAt:
      to.tx_at ||
      to.txAt ||
      metadata.fulfilled_at ||
      metadata.fulfilledAt ||
      metadata.swapped_at ||
      metadata.swappedAt ||
      payload.completedAt,
    raw: intent,
  };
};

const createSwap = (payload) =>
  handle(async () => {
    let quote = payload.quote?.raw || payload.quote || {};
    const fromAddress = normalizeWalletAddress(
      payload.fromAddress ||
      payload.userAddress ||
      ""
    );
    const toAddress = normalizeWalletAddress(
      payload.toAddress ||
      payload.address ||
      payload.walletAddress ||
      ""
    );
    const refundAddress = normalizeWalletAddress(payload.refundAddress || payload.refund_address || fromAddress);

    if (!fromAddress) {
      throw {
        status: 400,
        message: "Source wallet address is required for a DeFi intent.",
      };
    }

    if (!toAddress) {
      throw {
        status: 400,
        message: "Recipient wallet address is required for a DeFi intent.",
      };
    }

    if (
      shouldPreferWrappedSource(payload) &&
      (!quoteId(payload, quote) || !quoteUsesWrappedSource(payload, quote) || quoteExpired(quote))
    ) {
      const wrappedQuoteResult = await requestQuoteWithWalletRetry(payload, {
        preferWrappedSource: true,
      });
      quote = wrappedQuoteResult?.quote || wrappedQuoteResult;
    }

    if (!quoteId(payload, quote)) {
      throw {
        status: 400,
        message: "A fresh Changelly DeFi quote is required before creating an intent.",
      };
    }

    if (quoteExpired(quote)) {
      throw {
        status: 400,
        message: "The Changelly DeFi quote has expired. Refresh the quote and try again.",
      };
    }

    const intentShapes = intentShapeOrder();
    const errors = [];
    let normalizedResult;

    for (const shape of intentShapes) {
      const params = createIntentParams({
        payload,
        quote,
        fromAddress,
        toAddress,
        refundAddress,
        shape,
      });

      try {
        const result = await request({
          jsonRpcMethod: process.env.CHANGELLY_DEFI_SWAP_METHOD || "createIntent",
          restMethod: "post",
          restPath: endpointPath(
            process.env.CHANGELLY_DEFI_SWAP_PATH,
            "/v1/intents/",
            { preserveTrailingSlash: true }
          ),
          params,
        });
        normalizedResult = normalizeIntent(result, { ...payload, quote });
        break;
      } catch (err) {
        errors.push(err);

        if (!shouldTryNextIntentShape(err) || shape === intentShapes[intentShapes.length - 1]) {
          throw preferredIntentError(errors);
        }

        if (process.env.CHANGELLY_DEFI_LOG_INTENT_FALLBACKS === "true") {
          console.warn(
            `Changelly DeFi intent shape "${shape}" failed; retrying with the next supported shape.`
          );
        }
      }
    }

    return cacheIntent(normalizedResult);
  });

const getExchange = (id, payload = {}) =>
  handle(async () => {
    const cached = cachedIntent(id);
    const context = {
      ...(cached || {}),
      ...(payload || {}),
    };
    const intentsPath = endpointPath(process.env.CHANGELLY_DEFI_INTENTS_PATH, "/v1/intents");
    const statusPath = endpointPath(process.env.CHANGELLY_DEFI_STATUS_PATH, "/v1/intents/status");
    const statusRequests = [
      {
        restMethod: "get",
        restPath: appendPath(intentsPath, encodeURIComponent(id)),
        params: {},
      },
      {
        restMethod: "post",
        restPath: statusPath,
        params: { intent_id: id },
      },
    ];
    const errors = [];

    for (const statusRequest of statusRequests) {
      try {
        const result = await request({
          jsonRpcMethod: process.env.CHANGELLY_DEFI_STATUS_METHOD || "getStatus",
          ...statusRequest,
        });

        return cacheIntent(mergeIntentSnapshot(normalizeIntent(result, context), cached));
      } catch (err) {
        errors.push(err);
        const status = Number(err?.response?.status || err?.status);

        if (cached && (status === 400 || status === 404 || status === 405)) {
          return {
            ...cached,
            stale: true,
            statusMessage: "",
          };
        }

        if (!cached && shouldTryNextStatusRequest(err) && status !== 401 && status !== 403) {
          continue;
        }

        if (cached && (isNetworkError(err) || status >= 500)) {
          return {
            ...cached,
            stale: true,
            statusMessage: userSafeErrorMessage(err, "Changelly DeFi status is temporarily unavailable."),
          };
        }

        break;
      }
    }

    const finalError = errors[errors.length - 1];

    if (!cached && isNetworkError(finalError)) {
      return {
        id,
        intentId: id,
        status: "waiting",
        type: "defi",
        stale: true,
        statusMessage: "",
      };
    }

    if (cached) {
      return {
        ...cached,
        stale: true,
        statusMessage: userSafeErrorMessage(finalError, "Changelly DeFi status is temporarily unavailable."),
      };
    }

    throw finalError;
  });

const swapsQueryParams = (payload = {}) => {
  const params = providerRequestParams(payload);
  const aliases = {
    fromTokenId: "from_token_id",
    toTokenId: "to_token_id",
    fromNetworkId: "from_network_id",
    toNetworkId: "to_network_id",
    fromContractAddress: "from_contract_address",
    toContractAddress: "to_contract_address",
    swapCreatedFrom: "swap_created_from",
    swapCreatedTo: "swap_created_to",
  };

  for (const [source, target] of Object.entries(aliases)) {
    if (hasValue(params[source]) && !hasValue(params[target])) {
      params[target] = params[source];
    }

    delete params[source];
  }

  return params;
};

const normalizeSwapReport = (swap = {}) => ({
  ...normalizeIntent(swap, {}),
  approvalType: swap.approval_mechanism || swap.approvalType || swap.approval_type,
  intentCreatedAt: swap.intent_created_at,
  swapCreatedAt: swap.swap_created_at,
  swapUpdatedAt: swap.swap_updated_at,
  raw: swap,
});

const getSwaps = (payload = {}) =>
  handle(async () => {
    const result = await request({
      jsonRpcMethod: process.env.CHANGELLY_DEFI_SWAPS_METHOD || "getSwaps",
      restMethod: "get",
      restPath: endpointPath(
        process.env.CHANGELLY_DEFI_SWAPS_PATH,
        "/v1/swaps"
      ),
      params: swapsQueryParams(payload),
    });
    const list = Array.isArray(result)
      ? result
      : Array.isArray(result?.data)
        ? result.data
        : Array.isArray(result?.swaps)
          ? result.swaps
          : Array.isArray(result?.items)
            ? result.items
            : [];

    return {
      swaps: list.map(normalizeSwapReport),
      raw: result,
    };
  });

const addApproval = (payload) =>
  handle(async () => {
    const intentId = payload.intentId || payload.intent_id || payload.id;

    if (!intentId) {
      throw {
        status: 400,
        message: "Intent ID is required to add a DeFi approval.",
      };
    }

    const approvalType = payload.approvalType || payload.approval_type;
    const signedData = payload.signedData || payload.signed_data;
    const userAddress =
      payload.userAddress ||
      payload.user_address ||
      payload.sourceAddress ||
      payload.source_address ||
      payload.fromAddress ||
      payload.from_address;

    if (!approvalType || signedData === undefined || signedData === null || signedData === "") {
      throw {
        status: 400,
        message: "Approval type and signed data are required.",
      };
    }

    const restPath = appendPath(
      endpointPath(process.env.CHANGELLY_DEFI_INTENTS_PATH, "/v1/intents"),
      encodeURIComponent(intentId),
      "approvals"
    );
    const normalizedSignedData = normalizeApprovalSignedData({
      approvalType,
      signedData,
      userAddress,
    });
    const submitApproval = (approvalSignedData) =>
      request({
        jsonRpcMethod: process.env.CHANGELLY_DEFI_APPROVAL_METHOD || "addApproval",
        restMethod: "post",
        restPath,
        params: {
          approval_type: approvalType,
          signed_data: approvalSignedData,
        },
      });

    try {
      if (String(approvalType || "").toLowerCase() !== "cosign") {
        return acceptedApprovalResult(
          await submitApproval(normalizedSignedData),
          intentId,
          approvalType
        );
      }

      let lastError;

      for (const format of cosignSignedDataFormats()) {
        try {
          return acceptedApprovalResult(
            await submitApproval(
              approvalSignedDataForFormat({
                approvalType,
                signedData: normalizedSignedData,
                format,
              })
            ),
            intentId,
            approvalType
          );
        } catch (err) {
          if (isAlreadySubmittedApprovalError(err)) {
            return {
              id: intentId,
              intentId,
              approvalType,
              accepted: true,
              duplicate: true,
            };
          }

          lastError = err;

          if (!shouldTryNextApprovalFormat(err)) {
            throw err;
          }
        }
      }

      throw lastError;
    } catch (err) {
      if (isAlreadySubmittedApprovalError(err)) {
        return {
          id: intentId,
          intentId,
          approvalType,
          accepted: true,
          duplicate: true,
        };
      }

      throw err;
    }
  });

const getHealth = () =>
  handle(() =>
    request({
      jsonRpcMethod: process.env.CHANGELLY_DEFI_HEALTH_METHOD || "getHealth",
      restMethod: "get",
      restPath: endpointPath(
        process.env.CHANGELLY_DEFI_HEALTH_PATH,
        "/v1/health/",
        { preserveTrailingSlash: true }
      ),
    })
  );

module.exports = {
  getNetworks,
  getTokens,
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  getSwaps,
  addApproval,
  getHealth,
};
