const crypto = require("crypto");
const fs = require("fs");
const path = require("path");
const express = require("express");
const { getCountryFromIp, isMissingIp, isPrivateOrLocalIp } = require("../utils/ipGeo");
const {
  createAdminSession,
  deleteAdminSession,
  requireAdminSession,
} = require("../middleware/adminAuth");

const router = express.Router();
const BACKEND_ROOT = path.resolve(__dirname, "../..");

const LOG_SOURCES = {
  backend: process.env.REQUEST_LOG_FILE || path.join(BACKEND_ROOT, "logs", "request-response.log"),
};

const CEFI_PROVIDERS = new Set([
  "changelly-cefi",
  "kucoin",
  "kucoin-broker",
  "kucoin-futures",
]);

const DEFI_PROVIDERS = new Set([
  "changelly-defi",
  "sushi",
  "sideshift",
  "bridgers",
  "omnibridge",
  "xswap",
  "gmx",
]);

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const getAdminPassword = () => process.env.ADMIN_PASSWORD || process.env.KUCOIN_ADMIN_TOKEN || "";

const safeEqual = (left, right) => {
  const leftBuffer = Buffer.from(String(left || ""));
  const rightBuffer = Buffer.from(String(right || ""));
  return (
    leftBuffer.length === rightBuffer.length &&
    crypto.timingSafeEqual(leftBuffer, rightBuffer)
  );
};

const readTail = (filePath, maxBytes = 2 * 1024 * 1024) => {
  if (!fs.existsSync(filePath)) return "";
  const stat = fs.statSync(filePath);
  const start = Math.max(0, stat.size - maxBytes);
  const length = stat.size - start;
  const buffer = Buffer.alloc(length);
  const fd = fs.openSync(filePath, "r");

  try {
    fs.readSync(fd, buffer, 0, length, start);
  } finally {
    fs.closeSync(fd);
  }

  return buffer.toString("utf8");
};

const parseEntries = (content, source) =>
  content
    .split(/\n---\n/g)
    .map((chunk) => chunk.trim())
    .filter(Boolean)
    .map((chunk) => {
      try {
        return { ...JSON.parse(chunk), logSource: source };
      } catch {
        return {
          ts: "",
          logSource: source,
          parseError: true,
          raw: chunk.slice(0, 4000),
        };
      }
    });

const classifyEntry = (entry) => {
  const provider = String(entry.provider || "").toLowerCase();
  const pathText = String(entry.path || entry.url || "").toLowerCase();
  const bodyProvider = String(
    entry.request?.body?.provider ||
      entry.request?.body?.routedProvider ||
      entry.response?.body?.data?.provider ||
      ""
  ).toLowerCase();

  if (provider.includes("kucoin") || bodyProvider === "kucoin" || pathText.includes("/kucoin")) {
    return "kucoin";
  }

  if (CEFI_PROVIDERS.has(provider) || provider.includes("cefi")) {
    return "cefi";
  }

  if (
    DEFI_PROVIDERS.has(provider) ||
    provider.includes("defi") ||
    pathText.includes("/defi/") ||
    ["sushi", "sideshift", "bridgers", "omnibridge", "xswap", "gmx"].includes(bodyProvider)
  ) {
    return "defi";
  }

  if (pathText.includes("/exchange") || pathText.includes("/estimate")) {
    return "cefi";
  }

  return "system";
};

const collectValuesByKey = (value, keys, found = []) => {
  if (value === null || value === undefined) return found;
  if (Array.isArray(value)) {
    value.forEach((item) => collectValuesByKey(item, keys, found));
    return found;
  }
  if (typeof value !== "object") return found;

  Object.entries(value).forEach(([key, item]) => {
    if (keys.has(String(key).toLowerCase())) {
      found.push(item);
    }
    collectValuesByKey(item, keys, found);
  });

  return found;
};

const isSwapRelatedLog = (entry) => {
  const provider = String(entry.provider || "").toLowerCase();
  const pathText = String(entry.path || entry.url || "").toLowerCase();
  const bodyText = JSON.stringify({
    request: entry.request?.body,
    response: entry.response?.body,
  }).toLowerCase();

  if (
    pathText.includes("/estimate") ||
    pathText.includes("/quote") ||
    pathText.includes("/pairs") ||
    pathText.includes("/tokens") ||
    pathText.includes("/currencies") ||
    pathText.includes("/health") ||
    pathText.includes("/ranges")
  ) {
    return false;
  }

  return (
    pathText.includes("/exchange") ||
    pathText.includes("/defi/swap") ||
    pathText.includes("/defi/intent") ||
    pathText.includes("/kucoin/broker-program/swaps") ||
    provider.includes("changelly") ||
    provider.includes("sideshift") ||
    provider.includes("sushi") ||
    provider.includes("bridgers") ||
    provider.includes("omnibridge") ||
    provider.includes("xswap") ||
    provider.includes("kucoin") ||
    bodyText.includes("hashout") ||
    bodyText.includes("completedat")
  );
};

const isSuccessfulSwapLog = (entry) => {
  const httpStatus = Number(entry.status);
  if (Number.isFinite(httpStatus) && (httpStatus < 200 || httpStatus >= 300)) {
    return false;
  }

  if (!isSwapRelatedLog(entry)) {
    return false;
  }

  const body = entry.response?.body || {};
  if (body.success === false) return false;

  const statusValues = collectValuesByKey(body, new Set(["status", "state"])).map((value) =>
    String(value || "").trim().toLowerCase()
  );
  const successStatuses = new Set([
    "finished",
    "completed",
    "complete",
    "success",
    "successful",
    "succeeded",
    "done",
    "fulfilled",
  ]);

  if (statusValues.some((value) => successStatuses.has(value))) {
    return true;
  }

  const completedValues = collectValuesByKey(
    body,
    new Set(["completedat", "completed_at", "hashout", "hash_out", "payouttxid", "settletx"])
  );

  return completedValues.some((value) => {
    if (value === null || value === undefined) return false;
    if (typeof value === "string") return value.trim().length > 0;
    return Boolean(value);
  });
};

const isProviderApiLog = (entry) => {
  const source = String(entry.source || "").toLowerCase();
  const target = String(entry.target || "").toLowerCase();
  const direction = String(entry.direction || "").toLowerCase();
  const provider = String(entry.provider || "").trim();

  return (
    Boolean(provider) &&
    direction === "outgoing" &&
    (source === "provider-api" || target === "provider-api")
  );
};

const firstStringValue = (values) => {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) return text.split(",")[0].trim();
  }

  return "";
};

const getEntryIp = (entry) =>
  firstStringValue([
    entry.ip,
    entry.clientIp,
    entry.userIp,
    entry.request?.headers?.["x-forwarded-for"],
    entry.request?.headers?.["x-real-ip"],
    ...collectValuesByKey(
      {
        request: entry.request,
        response: entry.response,
      },
      new Set(["ip", "clientip", "client_ip", "userip", "user_ip", "remoteaddress", "remote_address"])
    ),
  ]);

const getEntryCountry = (entry) =>
  firstStringValue([
    entry.country,
    entry.countryCode,
    ...collectValuesByKey(
      {
        request: entry.request,
        response: entry.response,
      },
      new Set(["country", "countrycode", "country_code", "regioncountry", "region_country"])
    ),
  ]);

const enrichEntryGeo = async (entry) => {
  const ip = getEntryIp(entry) || "--";
  const existingCountry = getEntryCountry(entry);

  if (isMissingIp(ip)) {
    return {
      ...entry,
      ip: "--",
      country: "--",
      countryName: "",
      countryCode: "",
      isp: "Unknown",
    };
  }

  if (isPrivateOrLocalIp(ip)) {
    return {
      ...entry,
      ip,
      country: "LAN",
      countryName: "LAN",
      countryCode: "LAN",
      isp: "Localhost/LAN",
    };
  }

  const geo = await getCountryFromIp(ip);

  return {
    ...entry,
    ip,
    country: existingCountry || geo.countryCode || "CN",
    countryName: geo.countryName || existingCountry || "China",
    countryCode: geo.countryCode || existingCountry || "CN",
    isp: geo.isp || "Unknown",
  };
};

const loadLogs = async ({ source = "all", type = "all", q = "", limit = 200 } = {}) => {
  const selectedSources =
    source === "all"
      ? Object.entries(LOG_SOURCES)
      : Object.entries(LOG_SOURCES).filter(([name]) => name === source);
  const query = String(q || "").toLowerCase();
  const maxEntries = Math.max(1, Math.min(Number(limit) || 200, 1000));

  let entries = [];
  for (const [name, filePath] of selectedSources) {
    entries = entries.concat(parseEntries(readTail(filePath), name));
  }

  const filtered = entries
    .filter(isProviderApiLog)
    .map((entry) => {
      const successfulSwap = isSuccessfulSwapLog(entry);
      return {
        ...entry,
        category: successfulSwap ? "successful_swap" : classifyEntry(entry),
        successfulSwap,
      };
    })
    .filter((entry) =>
      type === "all" ||
      (type === "successful_swap" ? entry.successfulSwap : entry.category === type)
    )
    .filter((entry) => !query || JSON.stringify(entry).toLowerCase().includes(query))
    .sort((a, b) => String(b.ts || "").localeCompare(String(a.ts || "")))
    .slice(0, maxEntries);

  return Promise.all(filtered.map(enrichEntryGeo));
};

router.post(
  "/admin/login",
  asyncHandler(async (req, res) => {
    const configuredPassword = getAdminPassword();
    const password = String(req.body?.password || "");

    if (!configuredPassword) {
      res.status(503).json({
        success: false,
        error: "Admin password is not configured. Set ADMIN_PASSWORD in backend/.env.",
      });
      return;
    }

    if (!safeEqual(password, configuredPassword)) {
      res.status(401).json({ success: false, error: "Invalid admin password" });
      return;
    }

    const session = createAdminSession();
    res.json({
      success: true,
      data: {
        token: session.token,
        expiresAt: new Date(session.expiresAt).toISOString(),
      },
    });
  })
);

router.get(
  "/admin/session",
  requireAdminSession,
  asyncHandler(async (_req, res) => {
    res.json({ success: true, data: { authenticated: true } });
  })
);

router.post(
  "/admin/logout",
  requireAdminSession,
  asyncHandler(async (req, res) => {
    const token = String(req.headers.authorization || "").replace(/^Bearer\s+/i, "").trim();
    deleteAdminSession(token);
    res.json({ success: true });
  })
);

router.get(
  "/admin/logs",
  requireAdminSession,
  asyncHandler(async (req, res) => {
    const data = await loadLogs(req.query || {});
    res.set("Cache-Control", "no-store");
    res.json({
      success: true,
      data: {
        files: Object.fromEntries(
          Object.entries(LOG_SOURCES).map(([name, filePath]) => [
            name,
            {
              path: filePath,
              exists: fs.existsSync(filePath),
            },
          ])
        ),
        entries: data,
      },
    });
  })
);

module.exports = router;
