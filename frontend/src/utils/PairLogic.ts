import { Currency } from "../types";

type PairMap = Record<string, string[]>; // "fromKey" -> ["toKey1", "toKey2", ...]

const clean = (value?: string | null) => {
  return String(value || "").trim().toLowerCase();
};

// Generate a key for a currency: "ticker:network"
export function currencyKey(currency?: Currency | null) {
  if (!currency) return "";
  return `${clean(currency.ticker)}:${clean(currency.network)}`;
}

export function pairKey(from?: Currency | null, to?: Currency | null) {
  if (!from || !to) return "";
  return `${currencyKey(from)}>${currencyKey(to)}`;
}

export function withoutPairs(pairMap: PairMap, blockedPairs: Set<string>) {
  if (!blockedPairs.size) return pairMap;

  return Object.fromEntries(
    Object.entries(pairMap).map(([fromKey, toKeys]) => [
      fromKey,
      toKeys.filter((toKey) => !blockedPairs.has(`${fromKey}>${toKey}`)),
    ])
  );
}

// Compare two currencies
export function isSameCurrency(a?: Currency | null, b?: Currency | null) {
  return Boolean(a && b && currencyKey(a) === currencyKey(b));
}

// ---------------- Pair Map Logic ----------------

// Check if a currency pair is compatible in a PairMap
export function isCompatiblePair({
  from,
  to,
  pairMap,
}: {
  from: Currency | null;
  to: Currency | null;
  pairMap: PairMap;
}) {
  if (!from || !to) return false;

  const fromKey = currencyKey(from);
  const toKey = currencyKey(to);

  return pairMap[fromKey]?.includes(toKey) ?? false;
}

// Get all currencies that can be swapped **to** the given "to" currency
export function getCompatibleFromCurrencies({
  currencies,
  to,
  pairMap,
}: {
  currencies: Currency[];
  to: Currency | null;
  pairMap: PairMap;
}) {
  const enabledCurrencies = currencies.filter((c) => c.enabled !== false);
  if (!to || Object.keys(pairMap).length === 0) return enabledCurrencies;

  const toKey = currencyKey(to);

  return enabledCurrencies.filter((currency) => {
    if (isSameCurrency(currency, to)) return false;

    const fromKey = currencyKey(currency);
    const toList = pairMap[fromKey] || [];
    return toList.includes(toKey);
  });
}

// Get all currencies that can be swapped **from** the given "from" currency
export function getCompatibleToCurrencies({
  currencies,
  from,
  pairMap,
}: {
  currencies: Currency[];
  from: Currency | null;
  pairMap: PairMap;
}) {
  const enabledCurrencies = currencies.filter((c) => c.enabled !== false);
  if (!from || Object.keys(pairMap).length === 0) return enabledCurrencies;

  const fromKey = currencyKey(from);
  const allowedToKeys = new Set(pairMap[fromKey] || []);

  return enabledCurrencies.filter((currency) => {
    if (isSameCurrency(currency, from)) return false;

    const key = currencyKey(currency);
    return allowedToKeys.has(key);
  });
}

// ---------------- Amount Helpers ----------------

// Normalize input amount (max 8 significant digits)
export function normalizeAmount(value?: string) {
  if (!value) return "";

  const number = Number(value);

  if (!Number.isNaN(number) && Number.isFinite(number)) {
    return parseFloat(number.toPrecision(8)).toString();
  }

  return value;
}

// Check if amount is positive
export function isPositiveAmount(value?: string) {
  const number = Number(value);
  return Number.isFinite(number) && number > 0;
}

const optionalNumber = (value?: string | number) => {
  if (value === undefined || value === null || String(value).trim() === "") {
    return Number.NaN;
  }

  return Number(value);
};

// Validate sending amount against optional min/max
export function validateSendRange({
  sendAmount,
  min,
  max,
}: {
  sendAmount: string;
  min?: string | number;
  max?: string | number;
}) {
  const amount = Number(sendAmount);
  const minimum = optionalNumber(min);
  const maximum = optionalNumber(max);

  if (!Number.isFinite(amount) || amount <= 0) {
    return {
      valid: false,
      reason: "Enter a valid amount.",
    };
  }

  if (Number.isFinite(minimum) && amount < minimum) {
    return {
      valid: false,
      reason: `Minimum amount is ${minimum}`,
    };
  }

  if (Number.isFinite(maximum) && amount > maximum) {
    return {
      valid: false,
      reason: `Maximum amount is ${maximum}`,
    };
  }

  return {
    valid: true,
    reason: "",
  };
}

export function formatRangeReason(reason: string, ticker?: string) {
  const text = String(reason || "").trim();
  const symbol = String(ticker || "").trim().toUpperCase();

  if (!text) return "";
  if (!symbol || !/^(Minimum|Maximum) amount is /.test(text)) return text;

  return `${text.replace(/\.$/, "")} ${symbol}.`;
}
