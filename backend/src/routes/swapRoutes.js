const express = require("express");

const {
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
  createDefiSwap,
  getSolanaLatestBlockhash,
  logUserAgent
} = require("../controllers/swapController");
const { validateBody, validateQuery } = require("../middleware/validate");
const {
  createExchangeSchema,
  defiApprovalSchema,
  defiProviderQuerySchema,
  defiSwapsQuerySchema,
  defiQuoteSchema,
  defiSwapSchema,
  estimateSchema,
  rangeSchema,
} = require("../validators/swapValidator");

const router = express.Router();

router.post("/log-user-agent", logUserAgent);

router.get("/currencies", getCurrencies);
router.get("/pairs", getPairs);

router.post("/estimate", validateBody(estimateSchema), getEstimate);
router.post("/ranges", validateBody(rangeSchema), getRanges);

router.post("/exchange/check", checkExchange);
router.post("/exchange", validateBody(createExchangeSchema), createExchange);

router.get("/exchange/:id", getExchange);
router.put("/exchange/confirm", confirmExchange);

router.get("/defi/health", validateQuery(defiProviderQuerySchema), getDefiHealth);
router.get("/defi/networks", validateQuery(defiProviderQuerySchema), getDefiNetworks);
router.get("/defi/tokens", validateQuery(defiProviderQuerySchema), getDefiTokens);
router.get("/defi/pairs", validateQuery(defiProviderQuerySchema), getDefiPairs);
router.get("/defi/swaps", validateQuery(defiSwapsQuerySchema), getDefiSwaps);
router.get("/defi/intent/:id", validateQuery(defiProviderQuerySchema), getDefiIntent);
router.post("/defi/quote", validateBody(defiQuoteSchema), getDefiQuote);
router.post("/defi/ranges", validateBody(rangeSchema), getDefiRanges);
router.post("/defi/swap", validateBody(defiSwapSchema), createDefiSwap);
router.post("/defi/approval", validateBody(defiApprovalSchema), addDefiApproval);
router.get("/solana/latest-blockhash", getSolanaLatestBlockhash);

module.exports = router;
