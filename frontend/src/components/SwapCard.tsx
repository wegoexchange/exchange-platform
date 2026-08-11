import { useCallback, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import {
  ArrowRight,
  Lock,
  ArrowUpDown,
  AlertCircle,
} from "lucide-react";

import CurrencySelect from "../components/CurrencySelect";
import DefiProviderSelect from "../components/DefiProviderSelect";
import { useCurrencies } from "../hooks/useCurrencies";
import { useEstimate } from "../hooks/useEstimate";
import { useRanges } from "../hooks/useRanges";
import { usePairs } from "../hooks/usePairs";

import {
  getCompatibleFromCurrencies,
  getCompatibleToCurrencies,
  isCompatiblePair,
  isPositiveAmount,
  pairKey,
  normalizeAmount,
  validateSendRange,
  formatRangeReason,
  withoutPairs,
} from "../utils/PairLogic";

import type { Currency, DefiProvider, SwapMode } from "../types";

function displayUsd(value: unknown, fallback = "$0.00") {
  const text = String(value ?? "").trim();

  if (!text) return fallback;
  if (text === "--") return text;
  if (text.startsWith("$")) return text;

  return `$${text}`;
}

export default function SwapCard() {
  const navigate = useNavigate();
  const [swapMode, setSwapMode] = useState<SwapMode>("cefi");
  const [defiProvider, setDefiProvider] = useState<DefiProvider>("auto");
  const { currencies, loading: loadingCurrencies } = useCurrencies(swapMode, defiProvider);

  const btc: Currency = {
    ticker: "btc",
    network: "btc",
    providerTicker: "btc",
    name: "Bitcoin",
    image: "",
    enabled: true,
    isFiat: false,
    isAvailableFixed: true,
    isAvailableFloat: true,
  };

  const eth: Currency = {
    ticker: "eth",
    network: "eth",
    providerTicker: "eth",
    name: "Ethereum",
    image: "",
    enabled: true,
    isFiat: false,
    isAvailableFixed: true,
    isAvailableFloat: true,
  };

  const [from, setFrom] = useState<Currency | null>(btc);
  const [to, setTo] = useState<Currency | null>(eth);

  const [sendAmount, setSendAmount] = useState("");
  const [receiveAmount, setReceiveAmount] = useState("");
  const [activeField, setActiveField] = useState<"send" | "receive">("send");

  const [isFixedRate, setIsFixedRate] = useState(false);
  const [formError, setFormError] = useState("");
  const [blockedPairs, setBlockedPairs] = useState<Set<string>>(() => new Set());

  const { pairMap, loadingPairs, pairsError } = usePairs(isFixedRate, swapMode, defiProvider);
  const availablePairMap = useMemo(
    () => withoutPairs(pairMap, blockedPairs),
    [pairMap, blockedPairs]
  );

  /* ===================================================== */
  /* COMPATIBLE CURRENCIES */
  /* ===================================================== */
  const fromCurrencies = useMemo(() => {
    return getCompatibleFromCurrencies({ currencies, to, pairMap: availablePairMap });
  }, [currencies, to, availablePairMap]);

  const toCurrencies = useMemo(() => {
    return getCompatibleToCurrencies({ currencies, from, pairMap: availablePairMap });
  }, [currencies, from, availablePairMap]);
  const visibleToCurrencies = toCurrencies;

  const pairCompatible = isCompatiblePair({ from, to, pairMap: availablePairMap });
  const effectivePairCompatible = pairCompatible;
  const providerSelectionReady =
    swapMode === "cefi" ||
    defiProvider === "auto" ||
    Boolean(from?.provider === defiProvider && to?.provider === defiProvider);

  useEffect(() => {
    if (loadingCurrencies || !currencies.length) return;

    const hasCurrency = (selected: Currency | null) =>
      Boolean(
        selected &&
          currencies.some(
            (currency) =>
              currency.ticker === selected.ticker &&
              currency.network === selected.network
          )
      );

    if (from && !hasCurrency(from)) {
      setFrom(null);
      setSendAmount("");
    }

    if (to && !hasCurrency(to)) {
      setTo(null);
      setReceiveAmount("");
    }
  }, [currencies, loadingCurrencies, from, to]);

  /* ===================================================== */
  /* ESTIMATE */
  /* ===================================================== */
  const { estimate, loading } = useEstimate({
    from,
    to,
    amount: activeField === "send" ? sendAmount : receiveAmount,
    fixed: swapMode === "cefi" && isFixedRate,
    reverse: isFixedRate && activeField === "receive",
    mode: swapMode,
    provider: defiProvider,
    enabled: effectivePairCompatible && providerSelectionReady && !loadingPairs,
    onReset: useCallback(() => {
      if (activeField === "send") {
        setReceiveAmount("");
      } else {
        setSendAmount("");
      }
    }, [activeField]),
  });
  const routedEstimateProvider = normalizeDefiProvider(
    String(
      estimate?.routedProvider ||
        estimate?.provider ||
        estimate?.raw?.provider ||
        ""
    )
  );

  /* ===================================================== */
  /* AUTO SYNC */
  /* ===================================================== */
  useEffect(() => {
    if (!from || !to || !providerSelectionReady) {
      setReceiveAmount("");
      return;
    }

    if (estimate?.unavailable) {
      const unavailablePair = estimate.blockPair ? pairKey(from, to) : "";

      if (unavailablePair) {
        setBlockedPairs((previous) => {
          if (previous.has(unavailablePair)) return previous;
          const next = new Set(previous);
          next.add(unavailablePair);
          return next;
        });
      }

      setReceiveAmount("");
      return;
    }

    const estimatedAmount = estimate?.estimatedAmount;

    if (!isPositiveAmount(estimatedAmount)) return;

    if (activeField === "send") {
      setReceiveAmount(normalizeAmount(estimatedAmount));
    } else {
      setSendAmount(normalizeAmount(estimatedAmount));
    }
  }, [estimate, activeField, from, to, providerSelectionReady]);

  /* ===================================================== */
  /* RANGES */
  /* ===================================================== */
  const range = useRanges({
    from,
    to,
    fixed: swapMode === "cefi" && isFixedRate,
    reverse: isFixedRate && activeField === "receive",
    mode: swapMode,
    provider: defiProvider,
  });

  const selectedAmount = activeField === "send" ? sendAmount : receiveAmount;
  const rangeValidation = validateSendRange({
    sendAmount,
    min: estimate?.min ?? range.ranges?.min,
    max: estimate?.max ?? range.ranges?.max,
  });
  const hasValidAmount = isPositiveAmount(selectedAmount);
  const walletQuoteDeferred =
    false;
  const quoteUnavailable = Boolean(
    !walletQuoteDeferred &&
      (estimate?.unavailable ||
        (hasValidAmount && !loading && estimate && !isPositiveAmount(estimate.estimatedAmount))
      )
  );
  const quoteUnavailableMessage =
    estimate?.message ||
    "This route is not available for the selected amount. Try another token pair or amount.";
  const quoteUnavailableTone =
    quoteUnavailableMessage.toLowerCase().includes("not enabled") ||
    quoteUnavailableMessage.toLowerCase().includes("try omnibridge") ||
    quoteUnavailableMessage.toLowerCase().includes("does not currently support")
      ? "warning"
      : "danger";
  const quotePending =
    hasValidAmount &&
    Boolean(from) &&
    Boolean(to) &&
    effectivePairCompatible &&
    providerSelectionReady &&
    !quoteUnavailable &&
    !walletQuoteDeferred &&
    (loading || !estimate);
  const sendUsdLabel = quotePending
    ? "--"
    : displayUsd(estimate?.fromUsd, hasValidAmount ? "--" : "$0.00");
  const receiveUsdLabel =
    quoteUnavailable || walletQuoteDeferred || quotePending
      ? "--"
      : displayUsd(estimate?.toUsd, "$0.00");
  const receivePlaceholder = quoteUnavailable || walletQuoteDeferred || quotePending ? "--" : "0.00";
  const rangeMinimum = range.ranges?.min;
  const hasPositiveRangeMinimum = isPositiveAmount(String(rangeMinimum ?? ""));

  const canContinue =
    Boolean(from) &&
    Boolean(to) &&
    providerSelectionReady &&
    effectivePairCompatible &&
    hasValidAmount &&
    rangeValidation.valid &&
    !quoteUnavailable &&
    !loadingPairs;

  const rateModeLabel =
    swapMode === "defi" ? "DeFi & Cross-Chain" : isFixedRate ? "Fixed rate" : "Floating rate";
  const routeModeCaption =
    swapMode === "defi"
      ? defiProvider === "auto"
        ? routedEstimateProvider
          ? `Best route: ${providerDisplayName(routedEstimateProvider)}`
          : "Best partner route"
        : providerDisplayName(defiProvider)
      : isFixedRate
        ? "Editable receive amount"
        : "Estimated receive amount";

  /* ===================================================== */
  /* AUTO-CORRECT INCOMPATIBLE PAIR */
  /* ===================================================== */
  useEffect(() => {
    if (!from || !to || loadingPairs || Object.keys(availablePairMap).length === 0) return;

    const stillCompatible = isCompatiblePair({ from, to, pairMap: availablePairMap });
    if (stillCompatible) return;

    const nextTo = getCompatibleToCurrencies({ currencies, from, pairMap: availablePairMap })[0];
    if (nextTo) {
      setTo(nextTo);
      setActiveField("send");
      setReceiveAmount("");
      setFormError("");
      return;
    }

    setTo(null);
    setReceiveAmount("");
  }, [from, to, availablePairMap, loadingPairs, currencies, swapMode, defiProvider]);

  /* ===================================================== */
  /* HELPERS */
  /* ===================================================== */
  function handleSendAmountChange(value: string) {
    setFormError("");
    setActiveField("send");
    setSendAmount(value);
  }

  function handleReceiveAmountChange(value: string) {
    if (!isFixedRate) return;
    setFormError("");
    setActiveField("receive");
    setReceiveAmount(value);
  }

  function handleSwap() {
    if (!from || !to) return;
    const prevFrom = from;
    const prevTo = to;
    const prevSend = sendAmount;
    const prevReceive = receiveAmount;

    setFrom(prevTo);
    setTo(prevFrom);
    setActiveField("send");
    setSendAmount(prevReceive || prevSend);
    setReceiveAmount("");
    setFormError("");
  }

  function handleRateModeChange(nextFixedRate: boolean) {
    setFormError("");
    if (swapMode === "defi") return;
    if (isFixedRate === nextFixedRate) return;
    setIsFixedRate(nextFixedRate);
    setActiveField("send");
    setReceiveAmount("");
  }

  function handleToggleFixedRate() {
    handleRateModeChange(!isFixedRate);
  }

  function handleSwapMode(nextMode: SwapMode) {
    setSwapMode(nextMode);
    setDefiProvider(nextMode === "defi" ? "auto" : defiProvider);
    setBlockedPairs(new Set());
    setFormError("");
    setIsFixedRate(false);
    setActiveField("send");
    setFrom(null);
    setTo(null);
    setSendAmount("");
    setReceiveAmount("");
  }

  function handleDefiProviderChange(provider: DefiProvider) {
    setDefiProvider(provider);
    setBlockedPairs(new Set());
    setFormError("");
    setActiveField("send");
    setFrom(null);
    setTo(null);
    setSendAmount("");
    setReceiveAmount("");
  }

  function handleNavigate() {
    setFormError("");
    if (!from || !to) {
      setFormError("Please select both currencies.");
      return;
    }
    if (!effectivePairCompatible) {
      setFormError("This pair is not available for the selected rate mode.");
      return;
    }
    if (!providerSelectionReady) {
      setFormError("Please select a supported DeFi or cross-chain pair.");
      return;
    }
    if (!hasValidAmount) {
      setFormError("Please enter a valid amount.");
      return;
    }
    if (!rangeValidation.valid) {
      setFormError(
        formatRangeReason(rangeValidation.reason, from.ticker)
      );
      return;
    }
    if (estimate?.unavailable && !walletQuoteDeferred) {
      setFormError(estimate.message || "This exchange route is not available.");
      return;
    }

    navigate(
      `/swap/${from.ticker}/${from.network}/${to.ticker}/${to.network}/${sendAmount}/${isFixedRate}?mode=${swapMode}&provider=${defiProvider}`
    );
  }

  /* ===================================================== */
  /* RENDER */
  /* ===================================================== */
  return (
    <div className="flex items-center justify-center p-0 sm:p-2">
      <div className="w-full max-w-[560px] rounded-[18px] border border-[#22365C] bg-[#0B1730] p-4 shadow-[0_24px_70px_rgba(0,0,0,0.28)] sm:p-5">
        {/* HEADER */}
        <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-start sm:justify-between">
          <div>
            <h2 className="text-[22px] font-extrabold tracking-normal text-white">
              Swap crypto
            </h2>
            <p className="mt-1 text-[13px] font-semibold text-[#8FA6D1]">
              Live quote. You keep custody.
            </p>
          </div>

          <div className="grid w-full grid-cols-2 gap-1.5 rounded-[12px] border border-[#22365C] bg-[#101D38] p-1 sm:w-[260px]">
            <button
              type="button"
              onClick={() => handleSwapMode("cefi")}
              className={`relative h-9 min-w-0 rounded-[9px] px-3 text-[12px] font-extrabold leading-tight transition ${
                swapMode === "cefi" ? "bg-[#155EEF] text-white shadow-[0_10px_24px_rgba(21,94,239,0.24)]" : "text-[#A9B8D6] hover:bg-[#172843] hover:text-white"
              }`}
            >
              Exchange
            </button>
            <button
              type="button"
              onClick={() => handleSwapMode("defi")}
              className={`relative h-9 min-w-0 rounded-[9px] px-3 text-[12px] font-extrabold leading-tight transition ${
                swapMode === "defi" ? "bg-[#155EEF] text-white shadow-[0_10px_24px_rgba(21,94,239,0.24)]" : "text-[#A9B8D6] hover:bg-[#172843] hover:text-white"
              }`}
            >
              DeFi
            </button>
          </div>
        </div>

        {/* YOU SEND */}
        <div className="mt-4 overflow-hidden rounded-[14px] border border-[#22365C] bg-[#0F1B35] transition focus-within:border-[#4B77D8]">
          <div className="grid grid-cols-1 sm:grid-cols-[132px_1fr_1fr]">
            <div className="flex items-center px-5 pt-4 sm:pt-0">
              <p className="text-[14px] font-extrabold uppercase text-[#A9B8D6]">You send</p>
            </div>

            <div className="flex flex-col items-end justify-center px-5 py-4">
              {loading && activeField === "receive" ? (
                <AmountSkeleton />
              ) : (
                <input
                  value={sendAmount}
                  onChange={(e) => handleSendAmountChange(e.target.value)}
                  inputMode="decimal"
                  placeholder="0.00"
                  className="w-full bg-transparent text-right text-[24px] font-extrabold tracking-normal text-white outline-none placeholder:text-[#52678F]"
                />
              )}
              {(
                <p className="mt-1 text-[13px] font-bold text-[#8FA6D1]">
                  ≈ {sendUsdLabel}
                </p>
              )}
            </div>

            <div className="border-t border-[#22365C] bg-[#101D38] sm:border-l sm:border-t-0">
              <CurrencySelect
                value={from}
                currencies={fromCurrencies}
                onChange={(value) => {
                  setFormError("");
                  setFrom(value);
                  setActiveField("send");
                  setReceiveAmount("");
                }}
                loading={loadingCurrencies || loadingPairs}
                preserveOrder={swapMode === "defi"}
              />
            </div>
          </div>
        </div>

        {/* ALERTS */}
        {pairsError && !quoteUnavailable && <InlineAlert tone="danger">{pairsError}</InlineAlert>}

        {from && to && !effectivePairCompatible && !loadingPairs && !pairsError && !quoteUnavailable && (
          <InlineAlert tone="danger">
            This pair is not available for {isFixedRate ? "fixed" : "floating"} rate.
          </InlineAlert>
        )}

        {quoteUnavailable && (
          <InlineAlert tone={quoteUnavailableTone}>
            {quoteUnavailableMessage}
          </InlineAlert>
        )}

        {!quoteUnavailable && !rangeValidation.valid && sendAmount && (
          <InlineAlert tone="warning">
            {formatRangeReason(rangeValidation.reason, from?.ticker)}
          </InlineAlert>
        )}

        {!sendAmount && !receiveAmount && hasPositiveRangeMinimum && !estimate?.unavailable && (
          <InlineAlert tone="info">
            Minimum amount: {rangeMinimum} {from?.ticker?.toUpperCase()}
          </InlineAlert>
        )}

        {formError && <InlineAlert tone="danger">{formError}</InlineAlert>}

        {/* RATE ROW */}
        <div className="py-3">
          <div className="flex flex-col gap-3 rounded-[14px] border border-[#22365C] bg-[#0F1B35] px-3 py-3 sm:flex-row sm:items-center sm:justify-between">
            <div className="flex items-center gap-4">
              <button
                type="button"
                onClick={handleToggleFixedRate}
                disabled={loadingPairs || swapMode === "defi"}
                className={`flex h-10 w-10 items-center justify-center rounded-[12px] border bg-[#101D38] transition active:scale-95 disabled:cursor-not-allowed disabled:opacity-60 ${
                  isFixedRate ? "border-[#155EEF] text-[#7CA4FF]" : "border-[#22365C] text-[#8FA6D1] hover:border-[#3B62A8] hover:bg-[#172843] hover:text-white"
                }`}
                title="Toggle fixed rate"
              >
                <Lock size={21} strokeWidth={2.2} />
              </button>

              <div>
                  <span className="block text-[14px] font-extrabold text-[#DDE7FF]">
                  {loadingPairs ? "Loading pairs..." : rateModeLabel}
                </span>
                  <span className="block text-[12px] font-bold text-[#8FA6D1]">
                  {routeModeCaption}
                </span>
              </div>
            </div>

            <div className="flex w-full items-center gap-2 sm:w-auto">
              {swapMode === "defi" && (
                <DefiProviderSelect
                  value={defiProvider}
                  onChange={handleDefiProviderChange}
                  disabled={loadingCurrencies || loadingPairs}
                />
              )}

              <button
                type="button"
                onClick={handleSwap}
                disabled={!from || !to}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[12px] border border-[#22365C] bg-[#101D38] text-[#8FA6D1] transition hover:border-[#3B62A8] hover:bg-[#172843] hover:text-white active:scale-95 disabled:cursor-not-allowed disabled:opacity-50"
                title="Swap currencies"
              >
                <ArrowUpDown size={17} />
              </button>
            </div>
          </div>
        </div>

        {/* YOU GET */}
        <div className="overflow-hidden rounded-[14px] border border-[#22365C] bg-[#0F1B35] transition focus-within:border-[#4B77D8]">
          <div className="grid grid-cols-1 sm:grid-cols-[132px_1fr_1fr]">
            <div className="flex items-center px-5 pt-4 sm:pt-0">
              <p className="text-[14px] font-extrabold uppercase text-[#A9B8D6]">You get</p>
            </div>

            <div className="flex flex-col items-end justify-center px-5 py-4">
              {loading && activeField === "send" ? (
                <AmountSkeleton />
              ) : (
                <input
                  value={receiveAmount}
                  onChange={(e) => handleReceiveAmountChange(e.target.value)}
                  readOnly={!isFixedRate}
                  inputMode="decimal"
                  placeholder={receivePlaceholder}
                  className={`w-full bg-transparent text-right text-[24px] font-extrabold tracking-normal outline-none placeholder:text-[#52678F] ${
                    isFixedRate ? "text-white" : "cursor-not-allowed text-[#8FA6D1]"
                  }`}
                />
              )}
              {(
                <p className="mt-1 text-[13px] font-bold text-[#8FA6D1]">
                  ≈ {receiveUsdLabel}
                </p>
              )}
            </div>

            <div className="border-t border-[#22365C] bg-[#101D38] sm:border-l sm:border-t-0">
              <CurrencySelect
                value={to}
                currencies={visibleToCurrencies}
                onChange={(value) => {
                  setFormError("");
                  setTo(value);
                  setActiveField("send");
                  setReceiveAmount("");
                }}
                loading={loadingCurrencies || loadingPairs}
                preserveOrder={swapMode === "defi"}
              />
            </div>
          </div>
        </div>

        {/* BUTTON */}
        <button
          type="button"
          onClick={handleNavigate}
          disabled={!canContinue}
          className="mt-5 flex h-[58px] w-full items-center justify-center gap-3 rounded-[14px] bg-[#155EEF] text-[18px] font-extrabold text-white shadow-[0_12px_26px_rgba(21,94,239,0.28)] transition hover:bg-[#0F4CD6] active:scale-[0.99] disabled:cursor-not-allowed disabled:bg-[#24324C] disabled:text-[#7F91B6] disabled:shadow-none"
        >
          Swap Now
          <ArrowRight size={24} />
        </button>
      </div>
    </div>
  );
}

/* ===================================================== */

function AmountSkeleton() {
  return (
    <div className="flex w-full justify-end">
      <div className="h-[28px] w-[120px] animate-pulse rounded-lg bg-[#22365C]" />
    </div>
  );
}

/* ===================================================== */

function InlineAlert({
  tone,
  children,
}: {
  tone: "danger" | "warning" | "info";
  children: React.ReactNode;
}) {
  const styles = {
    danger: "border-[#7F1D1D] bg-[#2A1320] text-[#FCA5A5]",
    warning: "border-[#92400E] bg-[#2A1D10] text-[#FDBA74]",
    info: "border-[#244F9C] bg-[#101D38] text-[#7CA4FF]",
  };

  return (
    <div
      className={`mt-3 flex items-start gap-2 rounded-[12px] border px-4 py-3 text-sm font-bold ${styles[tone]}`}
    >
      <AlertCircle size={16} className="mt-[2px] shrink-0" />
      <span>{children}</span>
    </div>
  );
}

function normalizeDefiProvider(provider?: string): DefiProvider | "" {
  const normalized = String(provider || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

  if (normalized === "changelly" || normalized === "changelly_defi") return "changellydefi";
  if (normalized === "sideshiftai" || normalized === "side_shift" || normalized === "side_shift_ai") return "sideshift";
  if (normalized === "gmxio" || normalized === "gmx_io") return "gmx";
  if (normalized === "xspswap" || normalized === "xswapv2" || normalized === "xswap_v2") return "xswap";
  return normalized === "auto" ||
    normalized === "changellydefi" ||
    normalized === "omnibridge" ||
    normalized === "bridgers" ||
    normalized === "sushi" ||
    normalized === "sideshift" ||
    normalized === "gmx" ||
    normalized === "xswap"
    ? normalized
    : "";
}

function providerDisplayName(provider: DefiProvider) {
  if (provider === "auto") return "Best partner route";
  if (provider === "changellydefi") return "Changelly DeFi";
  if (provider === "omnibridge") return "OmniBridge";
  if (provider === "bridgers") return "Bridgers";
  if (provider === "sushi") return "Sushi Swap";
  if (provider === "sideshift") return "SideShift";
  if (provider === "gmx") return "GMX";
  if (provider === "xswap") return "XSwap";
  return "Best partner route";
}
