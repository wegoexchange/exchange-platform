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

const terminalStatuses = new Set(["finished", "failed", "expired", "refunded"]);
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
  const isActive = data.isActive === true;

  return (dealFunds > 0 || dealSize > 0) && !isActive;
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
  if (funds === null || funds <= 0) return "";

  const fee = numberValue(data.fee) || 0;
  if (upper(data.feeCurrency) === "USDT") {
    funds = Math.max(0, funds - fee);
  }

  const bufferBps = Math.min(
    1000,
    Math.max(0, Number(process.env.KUCOIN_SPOT_FUNDS_BUFFER_BPS || 10))
  );

  return amountText(funds * (1 - bufferBps / 10000));
};

const receivedAmountFromBuy = (buyDetail, fallback, currency) => {
  const data = orderData(buyDetail);
  let amount = numberValue(data.dealSize) ?? numberValue(fallback);
  if (amount === null || amount <= 0) return amountText(fallback);

  const fee = numberValue(data.fee) || 0;
  if (upper(data.feeCurrency) === upper(currency)) {
    amount = Math.max(0, amount - fee);
  }

  return amountText(amount, fallback);
};

const receivedAmountFromStep = (detail, step, fallback, currency) => {
  if (clean(step.side).toLowerCase() !== "sell") {
    return receivedAmountFromBuy(detail, fallback, currency);
  }

  const data = orderData(detail);
  let amount = numberValue(data.dealFunds) ?? numberValue(fallback);
  if (amount === null || amount <= 0) return amountText(fallback);

  const fee = numberValue(data.fee) || 0;
  if (upper(data.feeCurrency) === upper(currency)) {
    amount = Math.max(0, amount - fee);
  }

  return amountText(amount, fallback);
};

const spotRouteForExchange = (item) => {
  if (Array.isArray(item.quote?.route) && item.quote.route.length) {
    return item.quote.route;
  }

  if (!item.symbol || !item.side || item.side === "hold") return [];

  return [
    {
      symbol: item.symbol,
      side: item.side,
      inputCurrency: item.tickerFrom,
      outputCurrency: item.tickerTo,
      estimatedInput: item.amountFrom,
      estimatedOutput: item.amountTo,
    },
  ];
};

const marketOrderInput = ({ step, amount, index }) => {
  const side = clean(step.side).toLowerCase();
  const input = {
    clientOid: createId(`korder${index + 1}`),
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

const extractDepositAddress = (providerResponse) => {
  const rawData = providerResponse?.data || providerResponse || {};
  const data = Array.isArray(rawData)
    ? rawData.find((item) => clean(item?.address || item?.walletAddress || item?.depositAddress)) || {}
    : rawData;

  return {
    address:
      data.address ||
      data.walletAddress ||
      data.depositAddress ||
      (typeof data === "string" ? data : ""),
    memo: data.memo || data.tag || data.paymentId || "",
    raw: providerResponse,
  };
};

const toExchange = (item) => ({
  id: item.id,
  provider: "kucoin",
  type: "cefi",
  status: item.status,
  statusMessage: item.statusMessage || "",
  tickerFrom: item.tickerFrom,
  providerTickerFrom: item.tickerFrom,
  networkFrom: item.networkFrom || item.tickerFrom,
  tickerTo: item.tickerTo,
  providerTickerTo: item.tickerTo,
  networkTo: item.networkTo || item.tickerTo,
  amountFrom: item.amountFrom,
  amountTo: item.amountTo,
  addressFrom: item.depositAddress?.address || "",
  extraIdFrom: item.depositAddress?.memo || "",
  addressTo: item.addressTo,
  hashIn: item.hashIn || "",
  hashOut: item.hashOut || "",
  validUntil: item.validUntil,
  createdAt: item.createdAt,
  completedAt: item.completedAt || "",
  estimatedTime: "Usually 5-30 minutes after deposit confirmation",
  raw: {
    provider: "kucoin",
    symbol: item.symbol,
    side: item.side,
    route: item.quote?.route,
    order: item.order,
    withdrawal: item.withdrawal,
    checks: item.checks,
  },
});

const findDepositMatch = (exchange, depositsResponse) => {
  const deposits = Array.isArray(depositsResponse?.data)
    ? depositsResponse.data
    : Array.isArray(depositsResponse?.items)
      ? depositsResponse.items
      : Array.isArray(depositsResponse)
        ? depositsResponse
        : [];

  const expectedCurrency = upper(exchange.tickerFrom);
  const expectedAmount = Number(exchange.amountFrom);
  const depositAddress = clean(exchange.depositAddress?.address).toLowerCase();

  return deposits.find((deposit) => {
    const currency = upper(deposit.currency || deposit.coin || deposit.asset);
    const amount = Number(deposit.amount || deposit.size || deposit.value);
    const address = clean(deposit.address || deposit.walletAddress || deposit.toAddress).toLowerCase();
    const status = clean(deposit.status || deposit.state).toLowerCase();
    const currencyMatches = !currency || currency === expectedCurrency;
    const addressMatches = !address || !depositAddress || address === depositAddress;
    const amountMatches =
      !Number.isFinite(expectedAmount) ||
      !Number.isFinite(amount) ||
      Math.abs(amount - expectedAmount) <= Math.max(expectedAmount * 0.005, 0.00000001);
    const statusOk = !status || ["success", "finished", "done", "completed"].includes(status);

    return currencyMatches && addressMatches && amountMatches && statusOk;
  });
};

const createExchange = async (payload = {}) => {
  const tickerFrom = kucoin.normalizeKucoinTicker({
    ticker: payload.tickerFrom,
    providerTicker: payload.providerTickerFrom,
  });
  const tickerTo = kucoin.normalizeKucoinTicker({
    ticker: payload.tickerTo,
    providerTicker: payload.providerTickerTo,
  });
  const amountFrom = clean(payload.amount);
  const addressTo = clean(payload.addressTo);
  const networkFrom = clean(payload.networkFrom || tickerFrom);
  const chain = kucoin.normalizeKucoinChain(networkFrom, tickerFrom);

  if (!tickerFrom || !tickerTo || !Number.isFinite(Number(amountFrom)) || Number(amountFrom) <= 0) {
    const err = new Error("tickerFrom, tickerTo, and positive amount are required");
    err.status = 400;
    throw err;
  }

  if (!addressTo) {
    const err = new Error("Recipient address is required");
    err.status = 400;
    throw err;
  }

  const quote = await kucoin.estimateSpotQuote({
    from: tickerFrom,
    to: tickerTo,
    amount: amountFrom,
  });
  const depositResponse = await kucoin.getOrCreateDepositAddress({
    currency: tickerFrom,
    chain,
  });
  const depositAddress = extractDepositAddress(depositResponse);

  if (!depositAddress.address) {
    const err = new Error(`KuCoin did not return a ${tickerFrom} deposit address.`);
    err.status = 502;
    throw err;
  }

  return mutateStore((state) => {
    const id = createId("kcex");
    const createdAt = nowIso();
    const item = {
      id,
      provider: "kucoin",
      status: "waiting",
      statusMessage: `Send ${amountFrom} ${tickerFrom} to the KuCoin deposit address.`,
      tickerFrom,
      tickerTo,
      networkFrom,
      networkTo: clean(payload.networkTo || tickerTo),
      amountFrom,
      amountTo: quote.estimatedAmount,
      addressTo,
      depositAddress,
      quote,
      symbol: quote.symbol,
      side: quote.side,
      route: quote.route || [],
      order: null,
      withdrawal: null,
      hashIn: "",
      hashOut: "",
      checks: [],
      validUntil: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
      createdAt,
      updatedAt: createdAt,
    };

    state.kucoinExchanges[id] = item;
    appendAudit(state, {
      type: "kucoin.cefi_exchange.created",
      exchangeId: id,
      symbol: quote.symbol,
    });

    return toExchange(item);
  });
};

const executeOrderIfEnabled = async (item) => {
  if (item.order || process.env.KUCOIN_ENABLE_LIVE_SPOT_ORDERS !== "true") {
    return item;
  }

  const route = spotRouteForExchange(item);
  if (!route.length) {
    return {
      ...item,
      status: "exchanging",
      statusMessage: "No KuCoin spot order is required for this pair.",
      order: {
        route: [],
        createdAt: nowIso(),
      },
    };
  }

  const orders = [];
  let nextAmount = item.amountFrom;
  let finalAmountTo = item.amountTo;

  for (let index = 0; index < route.length; index += 1) {
    const step = route[index];
    const orderInput = marketOrderInput({
      step,
      amount: nextAmount,
      index,
    });
    const response = await kucoin.placeSpotOrder(orderInput);
    const detail = await waitForSpotOrderDetail(response);
    const record = {
      step,
      request: orderInput,
      response,
      detail,
      createdAt: nowIso(),
    };
    orders.push(record);

    if (index === 0 && route.length > 1) {
      nextAmount = spendableFundsFromSell(detail, step.estimatedOutput || item.quote?.intermediateAmount);
    } else {
      finalAmountTo = receivedAmountFromStep(detail, step, step.estimatedOutput || finalAmountTo, item.tickerTo);
    }

    mutateStore((state) => {
      const saved = state.kucoinExchanges?.[item.id];
      if (!saved || saved.order) return saved;

      saved.orderProgress = {
        route,
        orders,
        updatedAt: nowIso(),
      };
      saved.updatedAt = nowIso();
      appendAudit(state, {
        type: "kucoin.cefi_exchange.spot_order_leg_submitted",
        exchangeId: item.id,
        symbol: orderInput.symbol,
        side: orderInput.side,
      });
      return saved;
    });
  }

  return {
    ...item,
    status: "exchanging",
    statusMessage:
      process.env.KUCOIN_ENABLE_WITHDRAWALS === "true"
        ? "KuCoin spot market route completed. Preparing withdrawal."
        : "KuCoin spot market route completed. Withdrawal is disabled until enabled by admin.",
    amountTo: finalAmountTo || item.amountTo,
    order: {
      route,
      orders,
      createdAt: nowIso(),
    },
  };
};

const executeWithdrawalIfEnabled = async (item) => {
  if (item.withdrawal || process.env.KUCOIN_ENABLE_WITHDRAWALS !== "true") {
    return item;
  }

  const request = {
    currency: item.tickerTo,
    address: item.addressTo,
    amount: item.amountTo,
    chain: item.networkTo,
    remark: `WeGoExchange ${item.id}`,
  };
  const response = await kucoin.withdraw(request);
  const withdrawalId = response?.data?.withdrawalId || response?.data?.id || "";

  return {
    ...item,
    status: "finished",
    statusMessage: "KuCoin withdrawal submitted.",
    withdrawal: {
      request,
      response,
      createdAt: nowIso(),
    },
    hashOut: withdrawalId,
    completedAt: nowIso(),
  };
};

const refreshExchange = async (id) => {
  const current = readStore().kucoinExchanges?.[clean(id)];
  if (!current) {
    const err = new Error("KuCoin exchange not found");
    err.status = 404;
    throw err;
  }

  if (terminalStatuses.has(current.status)) {
    return toExchange(current);
  }

  let next = { ...current };

  const deposits = await kucoin
    .getDepositHistory({
      currency: current.tickerFrom,
      status: "SUCCESS",
    })
    .catch((err) => ({
      error: err.response?.data || err.message,
    }));
  const depositMatch = findDepositMatch(current, deposits);

  if (depositMatch || deposits?.error || recordEmptyDepositPolls()) {
    next.checks = [
      ...(next.checks || []),
      {
        at: nowIso(),
        type: "deposit_history",
        matched: Boolean(depositMatch),
        result: deposits,
      },
    ].slice(-20);
  }

  if (depositMatch && next.status === "waiting") {
    next = {
      ...next,
      status: "confirming",
      statusMessage: "Deposit detected. Waiting for KuCoin processing.",
      hashIn: depositMatch.walletTxId || depositMatch.txId || depositMatch.txHash || "",
    };
  }

  if (next.status === "confirming") {
    if (process.env.KUCOIN_ENABLE_LIVE_SPOT_ORDERS === "true") {
      next = await executeOrderIfEnabled(next);
    } else {
      next = {
        ...next,
        status: "exchanging",
        statusMessage:
          "Deposit detected. Live KuCoin order execution is disabled until KUCOIN_ENABLE_LIVE_SPOT_ORDERS=true.",
      };
    }
  }

  if (next.status === "exchanging" && next.order) {
    next = await executeWithdrawalIfEnabled(next);
  }

  if (JSON.stringify(next) === JSON.stringify(current)) {
    return toExchange(current);
  }

  next.updatedAt = nowIso();

  return mutateStore((state) => {
    state.kucoinExchanges[next.id] = next;
    appendAudit(state, {
      type: "kucoin.cefi_exchange.refreshed",
      exchangeId: next.id,
      status: next.status,
    });
    return toExchange(next);
  });
};

const getExchange = (id) => {
  const item = readStore().kucoinExchanges?.[clean(id)];
  if (!item) {
    const err = new Error("KuCoin exchange not found");
    err.status = 404;
    throw err;
  }

  return toExchange(item);
};

module.exports = {
  createExchange,
  getExchange,
  refreshExchange,
};
