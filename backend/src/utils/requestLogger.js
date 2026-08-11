const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const LOG_LIMIT = Number(process.env.REQUEST_LOG_VALUE_LIMIT || 12000);
const LOG_ENABLED = process.env.REQUEST_LOG_ENABLED !== "false";
const LOG_PATH =
  process.env.REQUEST_LOG_FILE ||
  path.join(process.cwd(), "logs", "request-response.log");
const LOG_PRETTY = process.env.REQUEST_LOG_PRETTY !== "false";
const LOG_INCOMING_REQUESTS = process.env.REQUEST_LOG_INCOMING_REQUESTS === "true";
const LOG_RESOURCE_REQUESTS = process.env.REQUEST_LOG_RESOURCE_REQUESTS === "true";
const LOG_PROVIDER_REQUESTS = process.env.REQUEST_LOG_PROVIDER_REQUESTS !== "false";
const LOG_PROVIDER_RESOURCE_REQUESTS = process.env.REQUEST_LOG_PROVIDER_RESOURCE_REQUESTS !== "false";

const resourceExtensions = new Set([
  ".css",
  ".js",
  ".map",
  ".ico",
  ".png",
  ".jpg",
  ".jpeg",
  ".gif",
  ".svg",
  ".webp",
  ".avif",
  ".woff",
  ".woff2",
  ".ttf",
  ".eot",
  ".mp4",
  ".webm",
  ".mp3",
  ".wav",
  ".pdf",
  ".txt",
  ".xml",
]);

const resourcePaths = new Set([
  "/favicon.ico",
  "/robots.txt",
  "/sitemap.xml",
  "/manifest.json",
  "/health",
]);

const resourceApiPaths = new Set([
  "/api/log-user-agent",
  "/api/currencies",
  "/api/pairs",
  "/api/ranges",
  "/api/defi/health",
  "/api/defi/tokens",
  "/api/defi/pairs",
  "/api/defi/ranges",
  "/api/solana/latest-blockhash",
]);

const resourceJsonRpcMethods = new Set([
  "getCurrencies",
  "getCurrenciesFull",
  "getPairs",
  "getPairsParams",
]);

const resourceProviderPaths = [
  "/v1/health",
  "/v1/networks",
  "/v1/tokens",
  "/api/v1/queryCoinList",
  "/api/exchangeRecord/getToken",
];

const sensitiveKeys = new Set([
  "authorization",
  "cookie",
  "set-cookie",
  "x-api-key",
  "x-api-signature",
  "x-admin-token",
  "changelly_cefi_private_key",
  "changelly_defi_private_key",
  "privatekey",
  "private_key",
  "seed",
  "mnemonic",
  "password",
  "passphrase",
  "apikey",
  "api_key",
  "api-secret",
  "apisecret",
  "api_secret",
  "secret",
  "signature",
  "kc-api-key",
  "kc-api-sign",
  "kc-api-timestamp",
  "kc-api-passphrase",
  "kc-api-partner",
  "kc-api-partner-sign",
  "kc-api-partner-verify",
  "kc-broker-name",
  "signed_data",
  "signeddata",
  "signedtransaction",
  "txdata",
  "txhash",
]);

const ensureLogDir = () => {
  fs.mkdirSync(path.dirname(LOG_PATH), { recursive: true });
};

const truncate = (value) => {
  const text = typeof value === "string" ? value : JSON.stringify(value);
  if (!text || text.length <= LOG_LIMIT) return value;

  return `${text.slice(0, LOG_LIMIT)}... [truncated ${text.length - LOG_LIMIT} chars]`;
};

const tryParseJsonString = (value) => {
  const text = String(value || "").trim();

  if (!text || !["{", "["].includes(text[0])) return undefined;

  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
};

const sanitize = (value, depth = 0) => {
  if (value === null || value === undefined) return value;
  if (depth > 8) return "[max-depth]";

  if (Buffer.isBuffer(value)) return `[buffer:${value.length}]`;
  if (typeof value === "string") {
    const parsed = tryParseJsonString(value);
    return parsed === undefined ? truncate(value) : sanitize(parsed, depth + 1);
  }
  if (typeof value !== "object") return value;

  if (Array.isArray(value)) {
    const maxItems = 100;
    const items = value.slice(0, maxItems).map((item) => sanitize(item, depth + 1));
    if (value.length > maxItems) items.push(`[truncated ${value.length - maxItems} items]`);
    return items;
  }

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      if (sensitiveKeys.has(String(key).toLowerCase())) {
        return [key, "[redacted]"];
      }

      return [key, sanitize(item, depth + 1)];
    })
  );
};

const appendLog = (entry) => {
  if (!LOG_ENABLED) return;

  try {
    ensureLogDir();
    const payload = {
      ts: new Date().toISOString(),
      ...sanitize(entry),
    };
    const serialized = LOG_PRETTY
      ? `${JSON.stringify(payload, null, 2)}\n---\n`
      : `${JSON.stringify(payload)}\n`;

    fs.appendFileSync(
      LOG_PATH,
      serialized,
      "utf8"
    );
  } catch (err) {
    if (process.env.NODE_ENV !== "production") {
      console.error("Request log write failed:", err.message);
    }
  }
};

const pathnameFrom = (value = "") => String(value || "").split("?")[0];

const isResourceRequest = (req) => {
  if (LOG_RESOURCE_REQUESTS) return false;

  const pathname = (req.path || req.originalUrl || "").split("?")[0];
  const extension = path.extname(pathname).toLowerCase();

  return (
    req.method === "OPTIONS" ||
    resourcePaths.has(pathname) ||
    resourceApiPaths.has(pathname) ||
    resourceExtensions.has(extension) ||
    pathname.startsWith("/assets/") ||
    pathname.startsWith("/images/") ||
    pathname.startsWith("/currencies-logo/") ||
    pathname.startsWith("/static/")
  );
};

const getJsonRpcMethod = (config = {}) => {
  try {
    const data = typeof config.data === "string" ? JSON.parse(config.data) : config.data;
    return data?.method || "";
  } catch {
    return "";
  }
};

const isResourceOutgoingRequest = (config = {}) => {
  if (LOG_RESOURCE_REQUESTS || LOG_PROVIDER_RESOURCE_REQUESTS) return false;

  const url = fullOutgoingUrl(config);
  const pathname = pathnameFrom(config.url || url);
  const jsonRpcMethod = getJsonRpcMethod(config);

  return (
    resourceJsonRpcMethods.has(jsonRpcMethod) ||
    resourceProviderPaths.some((resourcePath) => pathname.endsWith(resourcePath)) ||
    url.includes("api.coingecko.com/api/v3/simple/price")
  );
};

const fullIncomingUrl = (req) => {
  const protocol = req.headers["x-forwarded-proto"] || req.protocol || "http";
  const host = req.headers["x-forwarded-host"] || req.headers.host || "localhost";

  return `${String(protocol).split(",")[0]}://${String(host).split(",")[0]}${req.originalUrl}`;
};

const fullOutgoingUrl = (config = {}) => {
  try {
    return new URL(config.url || "", config.baseURL || undefined).toString();
  } catch {
    return config.url || "";
  }
};

const requestResponseLogger = (req, res, next) => {
  if (!LOG_INCOMING_REQUESTS) {
    next();
    return;
  }

  if (isResourceRequest(req)) {
    next();
    return;
  }

  const id = crypto.randomUUID();
  const startedAt = Date.now();
  const originalJson = res.json.bind(res);
  const originalSend = res.send.bind(res);

  res.json = (body) => {
    res.locals.responseBody = body;
    return originalJson(body);
  };

  res.send = (body) => {
    if (res.locals.responseBody === undefined) {
      res.locals.responseBody = body;
    }

    return originalSend(body);
  };

  res.on("finish", () => {
    appendLog({
      id,
      direction: "incoming",
      method: req.method,
      url: fullIncomingUrl(req),
      path: req.originalUrl,
      ip: req.ip,
      status: res.statusCode,
      durationMs: Date.now() - startedAt,
      request: {
        headers: req.headers,
        query: req.query,
        body: req.body,
      },
      response: {
        body: res.locals.responseBody,
      },
    });
  });

  next();
};

const attachAxiosLogging = (client, provider) => {
  client.interceptors.request.use((config) => {
    const skipRequestLog = !LOG_PROVIDER_REQUESTS || isResourceOutgoingRequest(config);

    config.metadata = {
      ...(config.metadata || {}),
      requestLogId: crypto.randomUUID(),
      startedAt: Date.now(),
      skipRequestLog,
    };

    if (!skipRequestLog) {
      appendLog({
        id: config.metadata.requestLogId,
        direction: "outgoing",
        source: "backend",
        target: "provider-api",
        provider,
        phase: "request",
        method: (config.method || "get").toUpperCase(),
        baseURL: config.baseURL,
        url: fullOutgoingUrl(config),
        path: config.url,
        request: {
          headers: config.headers,
          params: config.params,
          body: config.data,
        },
      });
    }

    return config;
  });

  client.interceptors.response.use(
    (response) => {
      const metadata = response.config.metadata || {};

      if (metadata.skipRequestLog) {
        return response;
      }

      appendLog({
        id: metadata.requestLogId,
        direction: "outgoing",
        source: "provider-api",
        target: "backend",
        provider,
        phase: "response",
        method: (response.config.method || "get").toUpperCase(),
        baseURL: response.config.baseURL,
        url: fullOutgoingUrl(response.config),
        path: response.config.url,
        status: response.status,
        durationMs: metadata.startedAt ? Date.now() - metadata.startedAt : undefined,
        response: {
          headers: response.headers,
          body: response.data,
        },
      });

      return response;
    },
    (error) => {
      const config = error.config || {};
      const metadata = config.metadata || {};

      if (metadata.skipRequestLog) {
        return Promise.reject(error);
      }

      appendLog({
        id: metadata.requestLogId || crypto.randomUUID(),
        direction: "outgoing",
        source: "provider-api",
        target: "backend",
        provider,
        phase: "error",
        method: (config.method || "get").toUpperCase(),
        baseURL: config.baseURL,
        url: fullOutgoingUrl(config),
        path: config.url,
        status: error.response?.status,
        durationMs: metadata.startedAt ? Date.now() - metadata.startedAt : undefined,
        error: {
          code: error.code,
          message: error.message,
        },
        response: error.response
          ? {
              headers: error.response.headers,
              body: error.response.data,
            }
          : undefined,
      });

      return Promise.reject(error);
    }
  );
};

module.exports = {
  appendLog,
  attachAxiosLogging,
  requestResponseLogger,
  sanitize,
};
