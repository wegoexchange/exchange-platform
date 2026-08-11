const fs = require("fs");
const path = require("path");
const provider = require("../providers/changelly");
const kucoinProvider = require("../providers/kucoin");
const kucoinExchangeService = require("../services/kucoinExchangeService");
const solanaRpc = require("../providers/solanaRpc");
const { getProvider } = require("../providers/defiRegistry");

// ----------------------
// User-Agent Logging
// ----------------------
function getClientIP(req) {
    const xff = req.headers["x-forwarded-for"];
    if (xff) {
        const ips = xff.split(",");
        const clientIP = ips[0].trim();
        if (clientIP.match(/^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/)) {
            return clientIP;
        }
    }
    const realIP = req.headers["x-real-ip"];
    if (realIP && realIP.match(/^(?:(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)\.){3}(?:25[0-5]|2[0-4][0-9]|[01]?[0-9][0-9]?)$/)) {
        return realIP;
    }
    const remoteAddr = req.socket?.remoteAddress || "unknown";
    return remoteAddr.replace(/^::ffff:/, '');
}

const logUserAgent = async (req, res, next) => {
  try {
    if (req.method !== "POST") {
      return res.status(405).json({ success: false, message: "Method not allowed" });
    }

    const { userAgent } = req.body;
    const ip = getClientIP(req);

    if (!userAgent) {
      return res.status(400).json({ success: false, message: "Missing userAgent" });
    }

    // Ensure logs folder exists
    const logDir = path.join(process.cwd(), "logs");
    if (!fs.existsSync(logDir)) {
      fs.mkdirSync(logDir);
    }

    const logFilePath = path.join(logDir, "user-agents.log");

    // Prepare log line with timestamp
    const logLine = `${ip} - [${new Date().toISOString()}] ${userAgent}\n`;

    // Append to file
    fs.appendFileSync(logFilePath, logLine, "utf8");

    res.json({ success: true, message: "User-Agent logged" });
  } catch (err) {
    next(err);
  }
};

// ----------------------
// Swap Controller Functions
// ----------------------
const getCurrencies = async (req, res, next) => {
  try {
    const data = await provider.getCurrencies();

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getPairs = async (req, res, next) => {
  try {
    const fixed = req.query.fixed === "true";

    const data = await provider.getPairs(fixed);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getEstimate = async (req, res, next) => {
  try {
    const selectedProvider = String(req.body.provider || "").trim().toLowerCase();
    const data =
      selectedProvider === "kucoin"
        ? await kucoinProvider.getEstimate(req.body)
        : await provider.getEstimate(req.body);

    res.json({ success: true, data });
  } catch (err) {
    if (err.status === 504) {
      const fromUsd = await provider.getUsdAmountForCurrency(req.body.from, req.body.amount);

      res.json({
        success: true,
        data: {
          unavailable: true,
          message: err.message,
          estimatedAmount: "",
          fromUsd,
          toUsd: "0.00",
        },
      });
      return;
    }

    next(err);
  }
};

const getRanges = async (req, res, next) => {
  try {
    const data = await provider.getRanges(req.body);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const checkExchange = async (req, res, next) => {
  try {
    const payload = {
      tickerFrom: req.body.from.ticker,
      networkFrom: req.body.from.network,
      tickerTo: req.body.to.ticker,
      networkTo: req.body.to.network,
      amount: req.body.amount,
      fixed: req.body.fixed
    };

    const data = await provider.checkExchange(payload);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const createExchange = async (req, res, next) => {
  try {
    const selectedProvider = String(req.body.provider || "").trim().toLowerCase();
    const data =
      selectedProvider === "kucoin"
        ? await kucoinExchangeService.createExchange(req.body)
        : await provider.createExchange(req.body);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getExchange = async (req, res, next) => {
  try {
    const id = String(req.params.id || "");
    const data = id.startsWith("kcex_")
      ? await kucoinExchangeService.refreshExchange(id)
      : await provider.getExchange(id);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const confirmExchange = async (req, res, next) => {
  try {
    const data = await provider.confirmExchange(req.body);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiTokens = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.query);
    const data = await defiProvider.getTokens(req.query);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiHealth = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.query);
    const data = await defiProvider.getHealth();

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiNetworks = async (req, res, next) => {
  try {
    const { name, provider: defiProvider } = getProvider(req.query);

    if (typeof defiProvider.getNetworks !== "function") {
      throw {
        status: 501,
        message: `${name} network listing is not supported yet.`,
      };
    }

    const data = await defiProvider.getNetworks(req.query);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiPairs = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.query);
    const data = await defiProvider.getPairs(req.query);

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiIntent = async (req, res, next) => {
  try {
    const { name, provider: defiProvider } = getProvider(req.query);

    if (typeof defiProvider.getExchange !== "function") {
      throw {
        status: 501,
        message: `${name} status polling is not supported yet.`,
      };
    }

    const data = await defiProvider.getExchange(req.params.id, {
      ...req.query,
      clientIp: getClientIP(req),
    });

    res.set("Cache-Control", "no-store");
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiSwaps = async (req, res, next) => {
  try {
    const { name, provider: defiProvider } = getProvider(req.query);

    if (typeof defiProvider.getSwaps !== "function") {
      throw {
        status: 501,
        message: `${name} swap reporting is not supported yet.`,
      };
    }

    const data = await defiProvider.getSwaps({
      ...req.query,
      clientIp: getClientIP(req),
    });

    res.set("Cache-Control", "no-store");
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const addDefiApproval = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.body);
    const data = await defiProvider.addApproval({
      ...req.body,
      clientIp: getClientIP(req),
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiQuote = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.body);
    const data = await defiProvider.getQuote({
      ...req.body,
      clientIp: getClientIP(req),
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getDefiRanges = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.body);
    const data = await defiProvider.getRanges({
      ...req.body,
      clientIp: getClientIP(req),
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const getSolanaLatestBlockhash = async (req, res, next) => {
  try {
    const data = await solanaRpc.getLatestBlockhash();

    res.set("Cache-Control", "no-store");
    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

const createDefiSwap = async (req, res, next) => {
  try {
    const { provider: defiProvider } = getProvider(req.body);
    const data = await defiProvider.createSwap({
      ...req.body,
      clientIp: getClientIP(req),
    });

    res.json({ success: true, data });
  } catch (err) {
    next(err);
  }
};

// ----------------------
// Export All Functions
// ----------------------
module.exports = {
  logUserAgent,
  getCurrencies,
  getPairs,
  getEstimate,
  getRanges,
  checkExchange,
  createExchange,
  getExchange,
  confirmExchange,
  getDefiHealth,
  getDefiNetworks,
  getDefiTokens,
  getDefiPairs,
  getDefiIntent,
  getDefiSwaps,
  addDefiApproval,
  getDefiQuote,
  getDefiRanges,
  getSolanaLatestBlockhash,
  createDefiSwap
};
