const kucoin = require("../providers/kucoin");
const {
  appendAudit,
  createId,
  mutateStore,
  nowIso,
  readStore,
} = require("../utils/localJsonStore");

const clean = (value) => String(value || "").trim();
const upper = (value) => clean(value).toUpperCase();
const recordEmptyDepositPolls = () => process.env.KUCOIN_RECORD_EMPTY_DEPOSIT_POLLS === "true";

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
const numberValue = (value) => {
  const number = Number(value);
  return Number.isFinite(number) ? number : null;
};
const amountText = (value, fallback = "") => {
  const number = numberValue(value);
  if (number === null || number <= 0) return clean(fallback);

  return number
    .toFixed(12)
    .replace(/\.?0+$/, "");
};
const orderData = (response) => response?.data || response || {};
const orderIdFromResponse = (response) => {
  const data = orderData(response);
  return clean(data.orderId || data.id || response?.orderId || response?.id);
};
const filledOrderDetail = (response) => {
  const data = orderData(response);
  const dealFunds = numberValue(data.dealFunds);
  const dealSize = numberValue(data.dealSize);
  return (dealFunds > 0 || dealSize > 0) && data.isActive !== true;
};
const waitForSpotOrderDetail = async (response) => {
  const orderId = orderIdFromResponse(response);
  if (!orderId) return response;

  const attempts = Math.max(1, Number(process.env.KUCOIN_SPOT_ORDER_POLL_ATTEMPTS || 6));
  const delayMs = Math.max(250, Number(process.env.KUCOIN_SPOT_ORDER_POLL_DELAY_MS || 1000));
  let latest = response;

  for (let attempt = 0; attempt < attempts; attempt += 1) {
    latest = await kucoin.getOrder({ orderId });
    if (filledOrderDetail(latest)) return latest;
    if (attempt < attempts - 1) await sleep(delayMs);
  }

  return latest;
};
const spendableFundsFromSell = (sellDetail, fallback) => {
  const data = orderData(sellDetail);
  let funds = numberValue(data.dealFunds) ?? numberValue(fallback);
  if (funds === null || funds <= 0) return amountText(fallback);

  const fee = numberValue(data.fee) || 0;
  if (upper(data.feeCurrency) === "USDT") {
    funds = Math.max(0, funds - fee);
  }

  const bufferBps = Math.min(
    1000,
    Math.max(0, Number(process.env.KUCOIN_SPOT_FUNDS_BUFFER_BPS || 10))
  );

  return amountText(funds * (1 - bufferBps / 10000), fallback);
};
const spotRouteForSwap = (swap) => {
  if (Array.isArray(swap.quote?.route) && swap.quote.route.length) {
    return swap.quote.route;
  }

  if (!swap.symbol || !swap.side || swap.side === "hold") return [];

  return [
    {
      symbol: swap.symbol,
      side: swap.side,
      inputCurrency: swap.from,
      outputCurrency: swap.to,
      estimatedInput: swap.amountFrom,
      estimatedOutput: swap.estimatedAmountTo,
    },
  ];
};
const marketOrderInput = ({ step, amount, clientOid }) => {
  const side = clean(step.side).toLowerCase();
  const input = {
    clientOid,
    symbol: upper(step.symbol),
    side,
    type: "market",
  };

  if (side === "sell") {
    input.size = amountText(amount);
  } else if (side === "buy") {
    input.funds = amountText(amount);
  } else {
    const err = new Error(`Unsupported KuCoin spot route side: ${step.side}`);
    err.status = 400;
    throw err;
  }

  return input;
};

const publicUser = (user) => {
  if (!user) return null;
  const { apiKeys, ...safe } = user;
  return {
    ...safe,
    hasApiKeys: Boolean(apiKeys && Object.keys(apiKeys).length),
  };
};

const redactSensitive = (value) => {
  if (value === null || value === undefined) return value;
  if (Array.isArray(value)) return value.map(redactSensitive);
  if (typeof value !== "object") return value;

  return Object.fromEntries(
    Object.entries(value).map(([key, item]) => {
      const normalized = key.toLowerCase();
      if (
        normalized.includes("secret") ||
        normalized.includes("passphrase") ||
        normalized.includes("password") ||
        normalized.includes("apikey") ||
        normalized === "key" ||
        normalized === "token"
      ) {
        return [key, "[redacted]"];
      }

      return [key, redactSensitive(item)];
    })
  );
};

const requireUserId = (value) => {
  const userId = clean(value);
  if (!userId) {
    const err = new Error("userId is required");
    err.status = 400;
    throw err;
  }
  return userId;
};

const requireSwap = (state, swapId) => {
  const swap = state.swaps[clean(swapId)];
  if (!swap) {
    const err = new Error("KuCoin broker swap not found");
    err.status = 404;
    throw err;
  }
  return swap;
};

const upsertUser = (payload = {}) =>
  mutateStore((state) => {
    const userId = requireUserId(payload.userId);
    const existing = state.users[userId] || {};
    const now = nowIso();
    const user = {
      id: userId,
      email: clean(payload.email || existing.email),
      kycStatus: clean(payload.kycStatus || existing.kycStatus || "pending"),
      kycLevel: clean(payload.kycLevel || existing.kycLevel),
      country: clean(payload.country || existing.country),
      riskScore: payload.riskScore ?? existing.riskScore ?? null,
      restricted: Boolean(payload.restricted ?? existing.restricted ?? false),
      status: clean(payload.status || existing.status || "active"),
      subAccount: existing.subAccount || null,
      depositAddresses: existing.depositAddresses || {},
      apiKeys: existing.apiKeys || {},
      createdAt: existing.createdAt || now,
      updatedAt: now,
    };

    state.users[userId] = user;
    appendAudit(state, {
      type: existing.id ? "kucoin.user.updated" : "kucoin.user.created",
      userId,
    });

    return publicUser(user);
  });

const listUsers = () => Object.values(readStore().users).map(publicUser);

const getUser = (userId) => publicUser(readStore().users[requireUserId(userId)]);

const ensureUserCanTrade = (user) => {
  if (!user) {
    const err = new Error("Broker user not found");
    err.status = 404;
    throw err;
  }

  if (user.status !== "active") {
    const err = new Error("Broker user is not active");
    err.status = 403;
    throw err;
  }

  if (user.restricted) {
    const err = new Error("Broker user is restricted");
    err.status = 403;
    throw err;
  }

  if (!["approved", "verified", "passed"].includes(clean(user.kycStatus).toLowerCase())) {
    const err = new Error("KYC must be approved before KuCoin broker trading");
    err.status = 403;
    throw err;
  }
};

const createSubAccountForUser = async (payload = {}) => {
  const userId = requireUserId(payload.userId);
  const state = readStore();
  const user = state.users[userId];
  ensureUserCanTrade(user);

  const subName =
    clean(payload.subName) ||
    clean(user.subAccount?.subName) ||
    `wego_${userId}`.replace(/[^a-zA-Z0-9_-]/g, "_").slice(0, 32);
  const requestBody = {
    subName,
    remarks: clean(payload.remarks || `WeGoExchange user ${userId}`),
    ...payload.extra,
  };

  let providerResponse = null;
  let dryRun = process.env.KUCOIN_ENABLE_SUB_ACCOUNT_CREATION !== "true";

  if (!dryRun) {
    providerResponse = await kucoin.createSubAccount(requestBody);
  }

  return mutateStore((nextState) => {
    const nextUser = nextState.users[userId];
    const subAccount = {
      id: providerResponse?.data?.uid || providerResponse?.data?.subUserId || subName,
      subName,
      status: dryRun ? "planned" : "created",
      dryRun,
      providerResponse: redactSensitive(providerResponse),
      createdAt: nextUser.subAccount?.createdAt || nowIso(),
      updatedAt: nowIso(),
    };

    nextUser.subAccount = subAccount;
    nextUser.updatedAt = nowIso();
    appendAudit(nextState, {
      type: dryRun ? "kucoin.subaccount.planned" : "kucoin.subaccount.created",
      userId,
      subName,
    });

    return {
      success: true,
      dryRun,
      subAccount,
    };
  });
};

const createSubAccountApiKeyForUser = async (payload = {}) => {
  const userId = requireUserId(payload.userId);
  const state = readStore();
  const user = state.users[userId];
  ensureUserCanTrade(user);

  const requestBody = {
    subName: clean(payload.subName || user.subAccount?.subName),
    passphrase: clean(payload.passphrase),
    remark: clean(payload.remark || `wego-${userId}`),
    permission: clean(payload.permission || "General,Trade"),
    ipWhitelist: clean(payload.ipWhitelist),
  };

  if (!requestBody.subName || !requestBody.passphrase) {
    const err = new Error("subName and passphrase are required for sub-account API key creation");
    err.status = 400;
    throw err;
  }

  let providerResponse = null;
  const dryRun = process.env.KUCOIN_ENABLE_SUB_ACCOUNT_API_KEYS !== "true";
  if (!dryRun) {
    providerResponse = await kucoin.createSubAccountApiKey(requestBody);
  }

  return mutateStore((nextState) => {
    const nextUser = nextState.users[userId];
    const keyId = createId("api_key");
    nextUser.apiKeys[keyId] = {
      id: keyId,
      subName: requestBody.subName,
      permission: requestBody.permission,
      ipWhitelist: requestBody.ipWhitelist,
      dryRun,
      providerResponse: redactSensitive(providerResponse),
      createdAt: nowIso(),
    };
    nextUser.updatedAt = nowIso();
    appendAudit(nextState, {
      type: dryRun ? "kucoin.subaccount_api_key.planned" : "kucoin.subaccount_api_key.created",
      userId,
      subName: requestBody.subName,
    });

    return {
      success: true,
      dryRun,
      apiKeyRecord: nextUser.apiKeys[keyId],
    };
  });
};

const getOrCreateDepositAddressForUser = async (payload = {}) => {
  const userId = requireUserId(payload.userId);
  const currency = upper(payload.currency);
  const chain = kucoin.normalizeKucoinChain(payload.chain, currency);

  if (!currency) {
    const err = new Error("currency is required");
    err.status = 400;
    throw err;
  }

  const state = readStore();
  const user = state.users[userId];
  ensureUserCanTrade(user);

  const addressKey = `${currency}:${chain || "default"}`;
  const existing = user.depositAddresses?.[addressKey];
  if (existing && payload.refresh !== true) {
    return {
      success: true,
      cached: true,
      address: existing,
    };
  }

  const providerResponse =
    payload.create === false
      ? await kucoin.getDepositAddress({ currency, chain })
      : await kucoin.getOrCreateDepositAddress({ currency, chain });
  const rawData = providerResponse?.data || providerResponse || {};
  const data = Array.isArray(rawData)
    ? rawData.find((item) => clean(item?.address || item?.walletAddress || item?.depositAddress)) || {}
    : rawData;
  const address = {
    currency,
    chain,
    address: data.address || data.walletAddress || data,
    memo: data.memo || data.tag || data.paymentId || "",
    raw: redactSensitive(providerResponse),
    createdAt: nowIso(),
  };

  return mutateStore((nextState) => {
    const nextUser = nextState.users[userId];
    nextUser.depositAddresses[addressKey] = address;
    nextUser.updatedAt = nowIso();
    appendAudit(nextState, {
      type: "kucoin.deposit_address.saved",
      userId,
      currency,
      chain,
    });

    return {
      success: true,
      cached: false,
      address,
    };
  });
};

const createSwapIntent = async (payload = {}) => {
  const userId = requireUserId(payload.userId);
  const state = readStore();
  const user = state.users[userId];
  ensureUserCanTrade(user);

  const from = upper(payload.from || payload.fromCurrency);
  const to = upper(payload.to || payload.toCurrency);
  const amount = clean(payload.amount);
  const recipientAddress = clean(payload.recipientAddress || payload.addressTo);
  const chain = clean(payload.chain || payload.depositChain);

  if (!from || !to || !Number.isFinite(Number(amount)) || Number(amount) <= 0) {
    const err = new Error("from, to, and positive amount are required");
    err.status = 400;
    throw err;
  }

  if (!recipientAddress) {
    const err = new Error("recipientAddress is required");
    err.status = 400;
    throw err;
  }

  const quote = await kucoin.estimateSpotQuote({ from, to, amount });
  const deposit = await getOrCreateDepositAddressForUser({
    userId,
    currency: from,
    chain,
    create: payload.createDepositAddress !== false,
  });

  return mutateStore((nextState) => {
    const swapId = createId("kswap");
    const swap = {
      id: swapId,
      userId,
      provider: "kucoin",
      status: "waiting_deposit",
      from,
      to,
      amountFrom: amount,
      estimatedAmountTo: quote.estimatedAmount,
      symbol: quote.symbol,
      side: quote.side,
      route: quote.route || [],
      recipientAddress,
      depositAddress: deposit.address,
      quote,
      order: null,
      withdrawal: null,
      checks: [],
      createdAt: nowIso(),
      updatedAt: nowIso(),
    };

    nextState.swaps[swapId] = swap;
    appendAudit(nextState, {
      type: "kucoin.swap.created",
      userId,
      swapId,
      symbol: quote.symbol,
    });

    return swap;
  });
};

const listSwaps = ({ userId } = {}) => {
  const swaps = Object.values(readStore().swaps);
  return userId ? swaps.filter((swap) => swap.userId === userId) : swaps;
};

const getSwap = (swapId) => readStore().swaps[clean(swapId)] || null;

const refreshSwap = async (swapId) => {
  const state = readStore();
  const swap = requireSwap(state, swapId);
  const deposits = await kucoin.getDepositHistory({
    currency: swap.from,
    status: "SUCCESS",
  }).catch((err) => ({
    error: err.response?.data || err.message,
  }));

  if (!recordEmptyDepositPolls()) {
    return swap;
  }

  return mutateStore((nextState) => {
    const nextSwap = requireSwap(nextState, swapId);
    nextSwap.checks.push({
      type: "deposit_history",
      at: nowIso(),
      result: deposits,
    });
    nextSwap.updatedAt = nowIso();
    appendAudit(nextState, {
      type: "kucoin.swap.refreshed",
      userId: nextSwap.userId,
      swapId: nextSwap.id,
    });
    return nextSwap;
  });
};

const executeSwapOrder = async (swapId, payload = {}) => {
  const state = readStore();
  const swap = requireSwap(state, swapId);
  const route = spotRouteForSwap(swap);

  let result;
  const orders = [];
  let nextAmount = payload.size || payload.funds || swap.amountFrom;
  let dryRun = payload.dryRun !== false || process.env.KUCOIN_ENABLE_LIVE_SPOT_ORDERS !== "true";

  for (let index = 0; index < route.length; index += 1) {
    const step = route[index];
    const clientOid = payload.clientOid && index === 0
      ? payload.clientOid
      : createId(`korder${index + 1}`);
    const orderInput = marketOrderInput({
      step,
      amount: nextAmount,
      clientOid,
    });
    let response;
    let detail;

    if (dryRun) {
      response = await kucoin.testSpotOrder({ ...orderInput, dryRun: true });
      detail = response;
      nextAmount = step.estimatedOutput || swap.quote?.intermediateAmount || swap.estimatedAmountTo;
    } else {
      response = await kucoin.placeSpotOrder(orderInput);
      detail = await waitForSpotOrderDetail(response);
      nextAmount = index === 0 && route.length > 1
        ? spendableFundsFromSell(detail, step.estimatedOutput || swap.quote?.intermediateAmount)
        : step.estimatedOutput || swap.estimatedAmountTo;
    }

    orders.push({
      clientOid,
      step,
      request: orderInput,
      response,
      detail,
      createdAt: nowIso(),
    });
  }

  result = route.length === 1 ? orders[0]?.response : { route, orders };

  return mutateStore((nextState) => {
    const nextSwap = requireSwap(nextState, swapId);
    nextSwap.order = {
      dryRun,
      route,
      orders,
      response: result,
      createdAt: nowIso(),
    };
    nextSwap.status = dryRun ? "order_dry_run" : "order_submitted";
    nextSwap.updatedAt = nowIso();
    appendAudit(nextState, {
      type: dryRun ? "kucoin.order.dry_run" : "kucoin.order.submitted",
      userId: nextSwap.userId,
      swapId: nextSwap.id,
      clientOid: orders[0]?.clientOid,
    });
    return nextSwap;
  });
};

const createWithdrawalForSwap = async (swapId, payload = {}) => {
  const state = readStore();
  const swap = requireSwap(state, swapId);
  const body = {
    currency: swap.to,
    address: payload.address || swap.recipientAddress,
    amount: clean(payload.amount || swap.estimatedAmountTo),
    chain: clean(payload.chain),
    memo: clean(payload.memo),
    remark: clean(payload.remark || `WeGoExchange ${swap.id}`),
  };

  const result = await kucoin.withdraw(body);

  return mutateStore((nextState) => {
    const nextSwap = requireSwap(nextState, swapId);
    nextSwap.withdrawal = {
      request: body,
      response: result,
      createdAt: nowIso(),
    };
    nextSwap.status = "withdrawal_submitted";
    nextSwap.updatedAt = nowIso();
    appendAudit(nextState, {
      type: "kucoin.withdrawal.submitted",
      userId: nextSwap.userId,
      swapId: nextSwap.id,
    });
    return nextSwap;
  });
};

const getBrokerDashboard = () => {
  const state = readStore();
  const swaps = Object.values(state.swaps);
  const users = Object.values(state.users);
  return {
    users: {
      total: users.length,
      active: users.filter((user) => user.status === "active").length,
      kycApproved: users.filter((user) =>
        ["approved", "verified", "passed"].includes(clean(user.kycStatus).toLowerCase())
      ).length,
      restricted: users.filter((user) => user.restricted).length,
    },
    swaps: {
      total: swaps.length,
      waitingDeposit: swaps.filter((swap) => swap.status === "waiting_deposit").length,
      orderDryRun: swaps.filter((swap) => swap.status === "order_dry_run").length,
      orderSubmitted: swaps.filter((swap) => swap.status === "order_submitted").length,
      withdrawalSubmitted: swaps.filter((swap) => swap.status === "withdrawal_submitted").length,
    },
    recentAudit: state.audit.slice(-20).reverse(),
  };
};

const getAudit = ({ limit = 100 } = {}) => {
  const count = Math.max(1, Math.min(Number(limit) || 100, 1000));
  return readStore().audit.slice(-count).reverse();
};

module.exports = {
  createSubAccountApiKeyForUser,
  createSubAccountForUser,
  createSwapIntent,
  createWithdrawalForSwap,
  executeSwapOrder,
  getAudit,
  getBrokerDashboard,
  getOrCreateDepositAddressForUser,
  getSwap,
  getUser,
  listSwaps,
  listUsers,
  refreshSwap,
  upsertUser,
};
