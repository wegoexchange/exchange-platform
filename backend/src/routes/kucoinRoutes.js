const express = require("express");
const kucoin = require("../providers/kucoin");
const brokerService = require("../services/kucoinBrokerService");

const router = express.Router();

const asyncHandler = (handler) => (req, res, next) =>
  Promise.resolve(handler(req, res, next)).catch(next);

const requireKuCoinAdmin = (req, res, next) => {
  const token = process.env.KUCOIN_ADMIN_TOKEN;

  if (!token) {
    res.status(403).json({
      success: false,
      error: "KuCoin admin APIs are disabled. Set KUCOIN_ADMIN_TOKEN to enable protected endpoints.",
    });
    return;
  }

  if (req.headers["x-admin-token"] !== token) {
    res.status(401).json({
      success: false,
      error: "Invalid KuCoin admin token.",
    });
    return;
  }

  next();
};

router.get(
  "/kucoin/test-auth",
  asyncHandler(async (_req, res) => {
    const [serverTime, accounts] = await Promise.all([
      kucoin.getServerTime(),
      kucoin.getAccounts(),
    ]);

    res.json({
      success: true,
      provider: "kucoin",
      serverTime,
      accountCount: Array.isArray(accounts?.data) ? accounts.data.length : 0,
      accounts,
    });
  })
);

router.get(
  "/kucoin/accounts",
  asyncHandler(async (req, res) => {
    const { currency, type } = req.query;
    const accounts = await kucoin.getAccounts({ currency, type });

    res.json({
      success: true,
      provider: "kucoin",
      accounts,
    });
  })
);

router.get(
  "/kucoin/ticker",
  asyncHandler(async (req, res) => {
    const symbol = String(req.query.symbol || "").trim();

    if (!symbol) {
      res.status(400).json({
        success: false,
        error: "symbol is required, e.g. BTC-USDT",
      });
      return;
    }

    const ticker = await kucoin.getTicker(symbol);

    res.json({
      success: true,
      provider: "kucoin",
      symbol: symbol.toUpperCase(),
      ticker,
    });
  })
);

router.get(
  "/kucoin/symbol/:symbol",
  asyncHandler(async (req, res) => {
    const symbol = String(req.params.symbol || "").trim();
    const data = await kucoin.getSymbol(symbol);

    res.json({
      success: true,
      provider: "kucoin",
      symbol: symbol.toUpperCase(),
      data,
    });
  })
);

router.post(
  "/kucoin/quote",
  asyncHandler(async (req, res) => {
    const quote = await kucoin.estimateSpotQuote(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      quote,
    });
  })
);

router.post(
  "/kucoin/order-test",
  asyncHandler(async (req, res) => {
    const result = await kucoin.testSpotOrder(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/order",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.placeSpotOrder(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.get(
  "/kucoin/deposit-address",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.getDepositAddress(req.query || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/deposit-address",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.createDepositAddress(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/withdraw",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.withdraw(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/sub-account",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.createSubAccount(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/sub-account/api-key",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.createSubAccountApiKey(req.body || {});

    res.json({
      success: true,
      provider: "kucoin",
      result,
    });
  })
);

router.post(
  "/kucoin/futures/order",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.placeFuturesOrder(req.body || {});

    res.json({
      success: true,
      provider: "kucoin-futures",
      result,
    });
  })
);

router.post(
  "/kucoin/broker/request",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const result = await kucoin.brokerRequest(req.body || {});

    res.json({
      success: true,
      provider: "kucoin-broker",
      result,
    });
  })
);

router.get(
  "/kucoin/broker-program/dashboard",
  requireKuCoinAdmin,
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: brokerService.getBrokerDashboard(),
    });
  })
);

router.get(
  "/kucoin/broker-program/audit",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: brokerService.getAudit(req.query || {}),
    });
  })
);

router.get(
  "/kucoin/broker-program/users",
  requireKuCoinAdmin,
  asyncHandler(async (_req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: brokerService.listUsers(),
    });
  })
);

router.post(
  "/kucoin/broker-program/users",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: brokerService.upsertUser(req.body || {}),
    });
  })
);

router.get(
  "/kucoin/broker-program/users/:userId",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const user = brokerService.getUser(req.params.userId);
    if (!user) {
      res.status(404).json({ success: false, error: "Broker user not found" });
      return;
    }
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: user,
    });
  })
);

router.post(
  "/kucoin/broker-program/users/:userId/sub-account",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.createSubAccountForUser({
        ...(req.body || {}),
        userId: req.params.userId,
      }),
    });
  })
);

router.post(
  "/kucoin/broker-program/users/:userId/sub-account/api-key",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.createSubAccountApiKeyForUser({
        ...(req.body || {}),
        userId: req.params.userId,
      }),
    });
  })
);

router.post(
  "/kucoin/broker-program/users/:userId/deposit-address",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.getOrCreateDepositAddressForUser({
        ...(req.body || {}),
        userId: req.params.userId,
      }),
    });
  })
);

router.get(
  "/kucoin/broker-program/swaps",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: brokerService.listSwaps(req.query || {}),
    });
  })
);

router.post(
  "/kucoin/broker-program/swaps",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.createSwapIntent(req.body || {}),
    });
  })
);

router.get(
  "/kucoin/broker-program/swaps/:swapId",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    const swap = brokerService.getSwap(req.params.swapId);
    if (!swap) {
      res.status(404).json({ success: false, error: "KuCoin broker swap not found" });
      return;
    }
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: swap,
    });
  })
);

router.post(
  "/kucoin/broker-program/swaps/:swapId/refresh",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.refreshSwap(req.params.swapId),
    });
  })
);

router.post(
  "/kucoin/broker-program/swaps/:swapId/order",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.executeSwapOrder(req.params.swapId, req.body || {}),
    });
  })
);

router.post(
  "/kucoin/broker-program/swaps/:swapId/withdraw",
  requireKuCoinAdmin,
  asyncHandler(async (req, res) => {
    res.json({
      success: true,
      provider: "kucoin-broker",
      data: await brokerService.createWithdrawalForSwap(req.params.swapId, req.body || {}),
    });
  })
);

module.exports = router;
