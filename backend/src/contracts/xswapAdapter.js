const axios = require("axios");
const cefiProvider = require("../providers/changelly");
const { XSWAP_CONTRACTS } = require("./xswapContracts");
const {
  clean,
  decimalToUnits,
  pairMapFromTokens,
  reconcileUsd,
  toProviderError,
  unitsToDecimal,
} = require("../providers/aggregatorUtils");

const ADAPTER = "xswapv2";
const PUBLIC_PROVIDER = "xswap";
const NATIVE_ADDRESS = "0xeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeeee";
const MAX_UINT256 = "0xffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffffff";
const ERC20_APPROVE_SELECTOR = "0x095ea7b3";
const GET_AMOUNTS_OUT_SELECTOR = "0xd06ca61f";
const SWAP_EXACT_TOKENS_FOR_TOKENS_SELECTOR = "0x38ed1739";
const SWAP_EXACT_ETH_FOR_TOKENS_SELECTOR = "0x7ff36ab5";
const SWAP_EXACT_TOKENS_FOR_ETH_SELECTOR = "0x18cbafe5";
const SLIPPAGE = process.env.XSWAP_DEFAULT_SLIPPAGE || "0.005";
const DEADLINE_SECONDS = Number(process.env.XSWAP_DEADLINE_SECONDS || 20 * 60);
const XSWAP_TOKEN_LIST_URL =
  process.env.XSWAP_TOKEN_LIST_URL ||
  "https://raw.githubusercontent.com/XSwapProtocol/xdc-token-list/master/mainnet.tokenlist.json";
const XSWAP_TOKEN_LIST_TTL_MS = Number(process.env.XSWAP_TOKEN_LIST_TTL_MS || 60 * 60 * 1000);
const XSWAP_TOKEN_ASSET_BASE =
  process.env.XSWAP_TOKEN_ASSET_BASE ||
  "https://raw.githubusercontent.com/XSwapProtocol/xdc-token-list/master/assets";

const xdc = XSWAP_CONTRACTS.xdc;
const orderCache = new Map();
let tokenCache = null;
let tokenCacheAt = 0;
let tokenLoadPromise = null;

const tokenDefinitions = [
  { ticker: "xdc", network: "xdc", name: "XDC", decimals: 18, native: true },
  { ticker: "wxdc", network: "xdc", name: "Wrapped XDC", decimals: 18, address: xdc.wrappedNative },
  { ticker: "xsp", network: "xdc", name: "XSwap Protocol", decimals: 18, address: "0x36726235dAdbdb4658D33E62a249dCA7c4B2bC68" },
  { ticker: "xtt", network: "xdc", name: "XTT", decimals: 18, address: "0x17476dc3eda45aD916cEAdDeA325B240A7FB259D" },
];

const configuredTokens = () => {
  const raw = String(process.env.XSWAP_TOKENS_JSON || "").trim();
  if (!raw) return [];

  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch (err) {
    console.warn("XSwap token config is not valid JSON:", err.message);
    return [];
  }
};

const to0xAddress = (value = "") => {
  const text = String(value || "").trim();
  if (/^xdc[a-fA-F0-9]{40}$/.test(text)) return `0x${text.slice(3)}`;
  return text;
};

const isAddress = (value = "") => /^0x[a-fA-F0-9]{40}$/.test(to0xAddress(value));

const tokenAssetLogo = (address = "") => {
  const normalized = to0xAddress(address);
  return isAddress(normalized) && XSWAP_TOKEN_ASSET_BASE
    ? `${XSWAP_TOKEN_ASSET_BASE.replace(/\/$/, "")}/${normalized}/logo.png`
    : "";
};

const normalizeToken = (definition = {}) => {
  const native = Boolean(definition.native);
  const address = native ? "" : to0xAddress(definition.address || definition.contractAddress);
  const ticker = clean(definition.ticker || definition.symbol);

  return {
    ticker,
    network: "xdc",
    providerTicker: native ? NATIVE_ADDRESS : address,
    name: definition.name || String(definition.ticker || definition.symbol || "").toUpperCase(),
    image: definition.image || definition.logoURI || definition.logo || tokenAssetLogo(address),
    enabled:
      definition.enabled !== false &&
      (native || isAddress(address)) &&
      (!definition.chainId || Number(definition.chainId) === Number(xdc.chainId)) &&
      Boolean(ticker),
    isFiat: false,
    isAvailableFixed: false,
    isAvailableFloat: true,
    mode: "defi",
    chainId: xdc.chainId,
    contractAddress: address,
    decimals: Number(definition.decimals ?? 18),
    provider: PUBLIC_PROVIDER,
    raw: {
      adapter: ADAPTER,
      protocol: "xswap",
      version: "v2",
      chainId: xdc.chainId,
      address: native ? NATIVE_ADDRESS : address,
      native,
      tokenList: definition.rawSource || definition.source || undefined,
      tags: definition.tags,
    },
  };
};

const fallbackTokens = [...tokenDefinitions, ...configuredTokens()].map(normalizeToken).filter((token) => token.enabled);

const dedupeTokens = (items = []) => {
  const seen = new Set();
  const tokens = [];

  for (const token of items) {
    if (!token?.enabled) continue;

    const key = token.raw?.native
      ? "native:xdc"
      : clean(token.contractAddress || token.providerTicker || `${token.ticker}:${token.network}`);
    if (!key || seen.has(key)) continue;

    seen.add(key);
    tokens.push(token);
  }

  return tokens;
};

const tokenListDefinitions = (tokenList = {}) => {
  const list = Array.isArray(tokenList.tokens) ? tokenList.tokens : [];

  return list
    .filter((token) => !token.chainId || Number(token.chainId) === Number(xdc.chainId))
    .map((token) => ({
      ...token,
      ticker: token.symbol,
      image: token.logoURI,
      rawSource: "xswap-token-list",
    }));
};

const loadTokenListTokens = async () => {
  if (!XSWAP_TOKEN_LIST_URL) return [];

  const response = await axios.get(XSWAP_TOKEN_LIST_URL, {
    timeout: Number(process.env.XSWAP_TOKEN_LIST_TIMEOUT_MS || 15000),
    headers: { Accept: "application/json" },
  });

  return tokenListDefinitions(response.data).map(normalizeToken).filter((token) => token.enabled);
};

const loadTokens = async () => {
  const now = Date.now();
  if (tokenCache && now - tokenCacheAt < XSWAP_TOKEN_LIST_TTL_MS) return tokenCache;
  if (tokenLoadPromise) return tokenLoadPromise;

  tokenLoadPromise = (async () => {
    try {
      tokenCache = dedupeTokens([
        ...fallbackTokens,
        ...(await loadTokenListTokens()),
      ]);
    } catch (err) {
      const reason = String(err?.message || err?.code || "network error");
      console.warn(`XSwap token list could not be loaded; using fallback tokens: ${reason}`);
      tokenCache = fallbackTokens;
    } finally {
      tokenCacheAt = Date.now();
      tokenLoadPromise = null;
    }

    return tokenCache;
  })();

  return tokenLoadPromise;
};

const handle = async (fn) => {
  try {
    return await fn();
  } catch (err) {
    console.error("XSwap Error:", err?.response?.data || err?.details || err?.message);
    throw toProviderError("XSwap", err);
  }
};

const rpc = async (method, params) => {
  const response = await axios.post(
    xdc.rpcUrl,
    { jsonrpc: "2.0", id: Date.now(), method, params },
    { timeout: Number(process.env.XSWAP_RPC_TIMEOUT_MS || 30000) }
  );

  if (response.data?.error) {
    throw {
      status: 502,
      message: response.data.error.message || "XSwap RPC error",
      details: response.data.error,
    };
  }

  return response.data?.result;
};

const word = (value) => {
  const bigint = typeof value === "bigint" ? value : BigInt(value || 0);
  return bigint.toString(16).padStart(64, "0");
};

const addressWord = (address) => to0xAddress(address).replace(/^0x/i, "").padStart(64, "0");

const encodeAddressArray = (addresses = []) => [
  word(addresses.length),
  ...addresses.map(addressWord),
].join("");

const data = (selector, parts = []) => `${selector}${parts.join("")}`;

const tokenAddress = (token = {}) =>
  to0xAddress(token.raw?.address || token.contractAddress || token.providerTicker);

const isNativeToken = (token = {}) =>
  Boolean(token.raw?.native) || clean(token.ticker) === "xdc" || clean(tokenAddress(token)) === clean(NATIVE_ADDRESS);

const routerPath = (from, to) => {
  const fromAddress = isNativeToken(from) ? xdc.wrappedNative : tokenAddress(from);
  const toAddress = isNativeToken(to) ? xdc.wrappedNative : tokenAddress(to);

  return [fromAddress, toAddress].map(to0xAddress);
};

const amountInUnits = (payload = {}) => decimalToUnits(payload.amount, payload.from?.decimals || 18);

const slippageBps = (value = SLIPPAGE) => {
  const number = Number(value);
  if (!Number.isFinite(number) || number <= 0) return 50n;
  return BigInt(Math.min(5000, Math.max(1, Math.round(number * 10000))));
};

const amountOutMin = (amountOut, slippage = SLIPPAGE) => {
  const units = BigInt(String(amountOut || "0"));
  return ((units * (10000n - slippageBps(slippage))) / 10000n).toString();
};

const deadline = () => Math.floor(Date.now() / 1000) + DEADLINE_SECONDS;

const toRpcQuantity = (value) => {
  if (value === undefined || value === null || value === "") return undefined;
  const text = String(value).trim();
  if (/^0x[0-9a-f]+$/i.test(text)) return text;
  if (!/^\d+$/.test(text)) return text;
  return `0x${BigInt(text).toString(16)}`;
};

const normalizeTx = (tx = {}) =>
  Object.fromEntries(
    Object.entries({
      from: tx.from || undefined,
      to: tx.to,
      data: tx.data,
      value: toRpcQuantity(tx.value || "0"),
      chainId: toRpcQuantity(tx.chainId || xdc.chainId),
    }).filter(([, value]) => value !== undefined && value !== null && value !== "")
  );

const getAmountsOutData = (amount, path) =>
  data(GET_AMOUNTS_OUT_SELECTOR, [word(amount), word(64), encodeAddressArray(path)]);

const swapData = ({ from, to, amountIn, minOut, path, recipient }) => {
  if (isNativeToken(from)) {
    return data(SWAP_EXACT_ETH_FOR_TOKENS_SELECTOR, [
      word(minOut),
      word(128),
      addressWord(recipient),
      word(deadline()),
      encodeAddressArray(path),
    ]);
  }

  if (isNativeToken(to)) {
    return data(SWAP_EXACT_TOKENS_FOR_ETH_SELECTOR, [
      word(amountIn),
      word(minOut),
      word(160),
      addressWord(recipient),
      word(deadline()),
      encodeAddressArray(path),
    ]);
  }

  return data(SWAP_EXACT_TOKENS_FOR_TOKENS_SELECTOR, [
    word(amountIn),
    word(minOut),
    word(160),
    addressWord(recipient),
    word(deadline()),
    encodeAddressArray(path),
  ]);
};

const approvalData = (spender, amount = MAX_UINT256) =>
  data(ERC20_APPROVE_SELECTOR, [addressWord(spender), word(amount)]);

const decodeUintArray = (hex = "") => {
  const cleanHex = String(hex || "").replace(/^0x/i, "");
  if (cleanHex.length < 128) return [];
  const length = Number(BigInt(`0x${cleanHex.slice(64, 128)}`));
  const values = [];

  for (let index = 0; index < length; index += 1) {
    const start = 128 + index * 64;
    const chunk = cleanHex.slice(start, start + 64);
    if (chunk.length === 64) values.push(BigInt(`0x${chunk}`).toString());
  }

  return values;
};

const quoteAmounts = async (payload = {}) => {
  const amountIn = amountInUnits(payload);
  const path = routerPath(payload.from, payload.to);
  const result = await rpc("eth_call", [
    {
      to: xdc.v2.router,
      data: getAmountsOutData(amountIn, path),
    },
    "latest",
  ]);
  const amounts = decodeUintArray(result);

  if (amounts.length < 2 || BigInt(amounts[amounts.length - 1] || 0) <= 0n) {
    throw { status: 400, message: "XSwap V2 could not quote this XDC route." };
  }

  return { amountIn, amountOut: amounts[amounts.length - 1], amounts, path };
};

const getTokens = () => loadTokens();

const getPairs = async () => pairMapFromTokens(await loadTokens());

const getQuote = (payload = {}) =>
  handle(async () => {
    if (Number(payload.from?.chainId || 0) !== xdc.chainId || Number(payload.to?.chainId || 0) !== xdc.chainId) {
      throw { status: 400, message: "XSwap V2 only supports XDC Network swaps." };
    }

    const quote = await quoteAmounts(payload);
    const fromUsd = await cefiProvider.getUsdAmountForCurrency(payload.from, payload.amount);
    const amountTo = unitsToDecimal(quote.amountOut, payload.to?.decimals || 18);
    const toUsd = await cefiProvider.getUsdAmountForCurrency(payload.to, amountTo);
    const usd = reconcileUsd(fromUsd, toUsd);

    return {
      estimatedAmount: amountTo,
      amountFrom: String(payload.amount || ""),
      amountTo,
      fromUsd: usd.fromUsd,
      toUsd: usd.toUsd,
      provider: PUBLIC_PROVIDER,
      routedProvider: PUBLIC_PROVIDER,
      routeAdapter: ADAPTER,
      raw: {
        routeAdapter: ADAPTER,
        routeKind: "contract",
        protocol: "xswap",
        version: "v2",
        chainId: xdc.chainId,
        router: xdc.v2.router,
        path: quote.path,
        amountIn: quote.amountIn,
        amountOut: quote.amountOut,
        amountOutMin: amountOutMin(quote.amountOut, payload.slippage),
        slippage: payload.slippage || SLIPPAGE,
      },
    };
  });

const getRanges = () =>
  handle(async () => ({
    min: "0",
    max: "",
    provider: PUBLIC_PROVIDER,
    raw: {
      routeAdapter: ADAPTER,
      routeKind: "contract",
      protocol: "xswap",
      version: "v2",
      reason: "XSwap swaps are on-chain contract routes without provider-side deposit limits.",
    },
  }));

const cacheOrder = (order) => {
  if (order?.intentId) orderCache.set(String(order.intentId), order);
  if (order?.id) orderCache.set(String(order.id), order);
  return order;
};

const generatedOrderId = () => `xswap-v2-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;

const baseOrder = ({ payload, id, quote, status = "waiting", approvalType, paramsToSign, raw = {} }) => ({
  id,
  intentId: id,
  type: "defi",
  provider: PUBLIC_PROVIDER,
  routedProvider: PUBLIC_PROVIDER,
  routeAdapter: ADAPTER,
  status,
  statusMessage:
    status === "waiting"
      ? "Confirm the XSwap V2 transaction in your wallet."
      : "XSwap V2 transaction submitted. Waiting for XDC confirmation.",
  amountFrom: String(payload.amount || quote?.amountFrom || ""),
  amountTo: String(quote?.amountTo || quote?.estimatedAmount || ""),
  tickerFrom: clean(payload.from?.ticker),
  networkFrom: clean(payload.from?.network),
  tickerTo: clean(payload.to?.ticker),
  networkTo: clean(payload.to?.network),
  addressTo: payload.address || payload.toAddress || payload.userAddress || payload.walletAddress || "",
  approvalType,
  paramsToSign,
  txData: paramsToSign,
  raw: {
    routeAdapter: ADAPTER,
    routeKind: "contract",
    protocol: "xswap",
    version: "v2",
    ...raw,
  },
});

const createSwap = (payload = {}) =>
  handle(async () => {
    const recipient = payload.address || payload.toAddress || payload.userAddress || payload.walletAddress;
    const sender = payload.fromAddress || payload.sourceAddress || payload.userAddress || payload.walletAddress;

    if (!isAddress(recipient)) {
      throw { status: 400, message: "A valid XDC recipient wallet address is required for XSwap." };
    }
    if (!isAddress(sender)) {
      throw { status: 400, message: "Connect a valid XDC source wallet before creating an XSwap transaction." };
    }

    const quote = payload.quote?.raw?.routeAdapter === ADAPTER ? payload.quote : await getQuote(payload);
    const rawQuote = quote.raw || {};
    const amountIn = rawQuote.amountIn || amountInUnits(payload);
    const amountOut = rawQuote.amountOut;
    const minOut = rawQuote.amountOutMin || amountOutMin(amountOut, payload.slippage);
    const path = rawQuote.path || routerPath(payload.from, payload.to);
    const id = generatedOrderId();

    if (!isNativeToken(payload.from)) {
      const approvalTx = normalizeTx({
        from: to0xAddress(sender),
        to: tokenAddress(payload.from),
        data: approvalData(xdc.v2.router, amountIn),
        value: "0",
      });

      return cacheOrder(
        baseOrder({
          payload,
          id,
          quote,
          approvalType: "token-approval",
          paramsToSign: approvalTx,
          raw: {
            stage: "token-approval",
            quote: rawQuote,
            approvalToken: tokenAddress(payload.from),
            approvalSpender: xdc.v2.router,
            approvalAmount: amountIn,
          },
        })
      );
    }

    const swapTx = normalizeTx({
      from: to0xAddress(sender),
      to: xdc.v2.router,
      data: swapData({ from: payload.from, to: payload.to, amountIn, minOut, path, recipient }),
      value: amountIn,
    });

    return cacheOrder(
      baseOrder({
        payload,
        id,
        quote,
        approvalType: "transaction",
        paramsToSign: swapTx,
        raw: { stage: "swap", quote: rawQuote },
      })
    );
  });

const receiptStatus = async (hash) => {
  if (!hash) return "";
  const receipt = await rpc("eth_getTransactionReceipt", [hash]);
  if (!receipt) return "confirming";
  return receipt.status === "0x1" ? "finished" : "failed";
};

const getExchange = (id, context = {}) =>
  handle(async () => {
    const cached = orderCache.get(String(id)) || {};
    const hash = String(context.hashIn || context.txHash || context.approvalHash || cached.hashIn || cached.approvalHash || "");
    const status = hash ? await receiptStatus(hash) : cached.status || "waiting";

    return cacheOrder({
      ...cached,
      id: cached.id || String(id || ""),
      intentId: cached.intentId || String(id || ""),
      type: "defi",
      provider: PUBLIC_PROVIDER,
      routedProvider: PUBLIC_PROVIDER,
      routeAdapter: ADAPTER,
      approvalHash: hash || cached.approvalHash,
      hashIn: hash || cached.hashIn,
      hashOut: status === "finished" ? hash : cached.hashOut,
      status,
      statusMessage:
        status === "finished"
          ? "XSwap V2 swap completed."
          : status === "failed"
            ? "The XSwap V2 transaction failed on-chain."
            : hash
              ? "Waiting for the XSwap V2 transaction to confirm on XDC."
              : cached.statusMessage || "Confirm the XSwap V2 transaction in your wallet.",
      raw: {
        ...(cached.raw || {}),
        routeAdapter: ADAPTER,
        routeKind: "contract",
        protocol: "xswap",
        version: "v2",
      },
    });
  });

const addApproval = (payload = {}) =>
  handle(async () => {
    const id = String(payload.intentId || payload.intent_id || payload.id || "");
    const cached = orderCache.get(id) || {};
    const hash = String(payload.txHash || payload.hashIn || payload.approvalHash || payload.signedData || payload.signed_data || "");

    if (!id) {
      throw { status: 400, message: "XSwap order id is required to sync wallet approval." };
    }

    if (clean(payload.approvalType || payload.approval_type) === "token-approval") {
      const quote = cached.raw?.quote || cached.raw || {};
      const sourceAddress = payload.sourceAddress || payload.userAddress || payload.fromAddress || cached.paramsToSign?.from;
      const recipient = cached.addressTo;

      if (!isAddress(sourceAddress) || !isAddress(recipient)) {
        return cacheOrder({
          ...cached,
          approvalHash: hash,
          approvalAccepted: true,
          accepted: true,
          status: "waiting",
          statusMessage: "Token approval confirmed. Refresh the quote if the swap transaction is not available.",
        });
      }

      const swapTx = normalizeTx({
        from: to0xAddress(sourceAddress),
        to: xdc.v2.router,
        data: swapData({
          from: { native: false },
          to: { raw: { native: clean(cached.tickerTo) === "xdc" } },
          amountIn: quote.amountIn,
          minOut: quote.amountOutMin || amountOutMin(quote.amountOut || "0"),
          path: quote.path,
          recipient,
        }),
        value: "0",
      });

      return cacheOrder({
        ...cached,
        approvalHash: hash,
        approvalAccepted: true,
        accepted: true,
        approvalType: "transaction",
        paramsToSign: swapTx,
        txData: swapTx,
        status: "waiting",
        statusMessage: "Token approved. Confirm the XSwap V2 swap transaction in your wallet.",
        raw: {
          ...(cached.raw || {}),
          tokenApprovalHash: hash,
          stage: "swap-transaction",
        },
      });
    }

    return getExchange(id, {
      ...payload,
      txHash: hash,
      hashIn: hash,
      approvalHash: hash,
    });
  });

module.exports = {
  adapter: ADAPTER,
  getTokens,
  getPairs,
  getQuote,
  getRanges,
  createSwap,
  getExchange,
  addApproval,
};
