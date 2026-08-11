import {
  ShieldCheck,
  Plus,
  QrCode,
  ArrowUpDown,
  Loader2,
  AlertCircle,
  ChevronDown,
} from "lucide-react";

import { useNavigate, useParams, useSearchParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";
import CurrencySelect from "../components/CurrencySelect";
import DefiProviderSelect from "../components/DefiProviderSelect";
import WalletConnectModal from "../components/WalletConnectModal";

import { createDefiSwap, createExchange, getDefiQuote } from "../api/client";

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

import type { CefiProvider, Currency, DefiProvider, Exchange } from "../types";
import type { ConnectedSourceWallet, WalletChainFamily } from "../components/WalletConnectModal";
import {
  getEvmProviderForWallet,
  waitForEip6963Providers,
  type EvmBrowserProvider,
} from "../utils/walletProviders";

import { useCallback, useEffect, useMemo, useState } from "react";

function displayUsd(value: unknown, fallback: string) {
  const text = String(value ?? "").trim();

  if (!text) return fallback;
  if (text === "--") return text;
  if (text.startsWith("$")) return text;

  return text ? `$${text}` : fallback;
}

export default function SwapPage() {
  const navigate = useNavigate();
  const [searchParams, setSearchParams] = useSearchParams();
  const swapMode = searchParams.get("mode") === "defi" ? "defi" : "cefi";
  const providerParam = searchParams.get("provider");
  const defiProvider: DefiProvider = normalizeDefiProvider(providerParam || "") || "auto";
  const cefiProvider: CefiProvider = normalizeCefiProvider(providerParam || "") || "changelly";

  const { currencies, loading: loadingCurrencies } = useCurrencies(swapMode, defiProvider);

  const {
    fromTicker,
    fromNetwork,
    toTicker,
    toNetwork,
    amountIn,
    fixedRate,
  } = useParams();

  /* ===================================================== */
  /* CURRENCIES */
  /* ===================================================== */

  const [from, setFrom] = useState<Currency | null>(null);
  const [to, setTo] = useState<Currency | null>(null);

  /* ===================================================== */
  /* DUAL INPUT */
  /* ===================================================== */

  const [sendAmount, setSendAmount] = useState("");
  const [receiveAmount, setReceiveAmount] = useState("");

  const [activeField, setActiveField] =
    useState<"send" | "receive">("send");

  /* ===================================================== */
  /* SETTINGS */
  /* ===================================================== */

  const [sourceWalletAddress, setSourceWalletAddress] = useState("");
  const [connectedSourceWallet, setConnectedSourceWallet] =
    useState<ConnectedSourceWallet | null>(null);
  const [showSourceWalletModal, setShowSourceWalletModal] = useState(false);
  const [walletAddress, setWalletAddress] = useState("");

  const [extraIdTo, setExtraIdTo] = useState("");
  const [refundAddress, setRefundAddress] = useState("");
  const [refundExtraId, setRefundExtraId] = useState("");

  const [isFixedRate, setIsFixedRate] = useState(false);
  const [showAdvanced, setShowAdvanced] = useState(false);

  const [creating, setCreating] = useState(false);
  const [formError, setFormError] = useState("");
  const [blockedPairs, setBlockedPairs] = useState<Set<string>>(() => new Set());

  /* ===================================================== */
  /* INIT FROM PARAMS */
  /* ===================================================== */

  useEffect(() => {
    const fromCurrency = currencies.find(
      (c) =>
        c.ticker === fromTicker &&
        c.network === fromNetwork
    );

    const toCurrency = currencies.find(
      (c) =>
        c.ticker === toTicker &&
        c.network === toNetwork
    );

    setFrom(fromCurrency || null);
    setTo(toCurrency || null);
  }, [
    currencies,
    fromTicker,
    fromNetwork,
    toTicker,
    toNetwork,
  ]);

  useEffect(() => {
    setSendAmount(amountIn?.toString() ?? "0.1");
    setActiveField("send");
  }, [amountIn]);

  useEffect(() => {
    setIsFixedRate(fixedRate === "true");
  }, [fixedRate]);

  /* ===================================================== */
  /* PAIRS */
  /* ===================================================== */

  const { pairMap, loadingPairs, pairsError } = usePairs(isFixedRate, swapMode, defiProvider);
  const availablePairMap = useMemo(
    () => withoutPairs(pairMap, blockedPairs),
    [pairMap, blockedPairs]
  );

  /* ===================================================== */
  /* COMPATIBLE CURRENCIES */
  /* ===================================================== */
  const fromCurrencies = useMemo(() => {
    return getCompatibleFromCurrencies({
      currencies,
      to,
      pairMap: availablePairMap,
    });
  }, [currencies, to, availablePairMap]);

  const toCurrencies = useMemo(() => {
    return getCompatibleToCurrencies({
      currencies,
      from,
      pairMap: availablePairMap,
    });
  }, [currencies, from, availablePairMap]);
  const visibleToCurrencies = toCurrencies;

  const pairCompatible = isCompatiblePair({
    from,
    to,
    pairMap: availablePairMap,
  });
  const effectivePairCompatible = pairCompatible;
  const providerSelectionReady =
    swapMode === "cefi" ||
    defiProvider === "auto" ||
    Boolean(from?.provider === defiProvider && to?.provider === defiProvider);

  /* ===================================================== */
  /* ESTIMATE */
  /* ===================================================== */

  const isReverse =
    isFixedRate &&
    activeField === "receive";
  const sourceWalletChain = walletChainFamily(from);
  const sourceWalletLabel = from?.ticker?.toUpperCase() || "source";
  const sourceWalletForQuote = sourceWalletAddress.trim();
  const recipientWalletForQuote = walletAddress.trim();
  const preferWrappedSourceForQuote = providerRequiresWrappedNativeSource(
    from,
    defiProvider
  );
  const defiQuoteParams = useMemo(() => {
    if (swapMode !== "defi") return {};

    const quoteSourceAddress = sourceWalletForQuote;
    const quoteRecipientAddress = recipientWalletForQuote;
    if (!quoteSourceAddress) return {};

    const params: Record<string, string | boolean | undefined> = {
      fromAddress: quoteSourceAddress,
      userAddress: quoteSourceAddress,
      refundAddress: quoteSourceAddress,
      refund_address: quoteSourceAddress,
      preferWrappedSource: preferWrappedSourceForQuote,
      prepareWrappedNative: preferWrappedSourceForQuote,
      publicKey: sourceWalletChain === "solana" ? quoteSourceAddress : undefined,
      userSourcePublicKey: sourceWalletChain === "solana" ? quoteSourceAddress : undefined,
    };

    if (quoteRecipientAddress) {
      params.address = quoteRecipientAddress;
      params.walletAddress = quoteRecipientAddress;
      params.toAddress = quoteRecipientAddress;
    }

    return params;
  }, [
    swapMode,
    sourceWalletForQuote,
    recipientWalletForQuote,
    sourceWalletChain,
    preferWrappedSourceForQuote,
  ]);

  const {
    estimate,
    loading,
  } = useEstimate({
    from,
    to,

    amount:
      activeField === "send"
        ? sendAmount
        : receiveAmount,

    fixed: isFixedRate,

    reverse: isReverse,
    mode: swapMode,
    provider: defiProvider,
    cefiProvider,
    quoteParams: defiQuoteParams,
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
  const lockedEstimateProvider =
    routedEstimateProvider && routedEstimateProvider !== "auto"
      ? routedEstimateProvider
      : "";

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

    if (activeField === "receive") {
      setSendAmount(
        normalizeAmount(estimatedAmount)
      );
    } else {
      setReceiveAmount(
        normalizeAmount(estimatedAmount)
      );
    }
  }, [estimate, activeField, from, to, providerSelectionReady]);

  /* ===================================================== */
  /* RANGE */
  /* ===================================================== */

  const range = useRanges({
    from,
    to,
    fixed: isFixedRate,
    reverse: isReverse,
    mode: swapMode,
    provider: defiProvider,
  });

  /* ===================================================== */
  /* DERIVED STATE */
  /* ===================================================== */

  const selectedAmount =
    activeField === "send"
      ? sendAmount
      : receiveAmount;

  const hasValidAmount = isPositiveAmount(selectedAmount);
  const walletQuoteDeferred = false;
  const quoteUnavailable = Boolean(
    !walletQuoteDeferred &&
      (estimate?.unavailable ||
        (hasValidAmount && !loading && estimate && !isPositiveAmount(estimate.estimatedAmount)))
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
    quoteUnavailable || walletQuoteDeferred || quotePending || !isPositiveAmount(receiveAmount)
      ? "--"
      : displayUsd(estimate?.toUsd, "$0.00");
  const receivePlaceholder =
    quoteUnavailable || walletQuoteDeferred || quotePending ? "--" : "0.00";
  const summaryReceiveValue =
    quoteUnavailable || walletQuoteDeferred || !isPositiveAmount(receiveAmount)
      ? `-- ${to?.ticker?.toUpperCase() || ""}`
      : `${receiveAmount} ${to?.ticker?.toUpperCase() || ""}`;
  const rangeMinimum = range.ranges?.min;
  const hasPositiveRangeMinimum = isPositiveAmount(String(rangeMinimum ?? ""));

  const rangeValidation = validateSendRange({
    sendAmount,
    min: estimate?.min ?? range.ranges?.min,
    max: estimate?.max ?? range.ranges?.max,
  });
  const hasAdvancedFields = swapMode === "cefi";
  const requiresSourceAddress = swapMode === "defi";

  const canCreateExchange =
    Boolean(from) &&
    Boolean(to) &&
    providerSelectionReady &&
    (!requiresSourceAddress || Boolean(sourceWalletAddress.trim())) &&
    Boolean(walletAddress.trim()) &&
    (swapMode === "defi" || !isFixedRate || Boolean(refundAddress.trim())) &&
    hasValidAmount &&
    rangeValidation.valid &&
    effectivePairCompatible &&
    !quoteUnavailable &&
    !walletQuoteDeferred &&
    !creating &&
    !loadingPairs;
  const routeModeLabel =
    swapMode === "defi" ? "DeFi & Cross-Chain" : isFixedRate ? "Fixed rate" : "Floating rate";
  const routeModeCaption =
    swapMode === "defi"
      ? defiProvider === "auto"
        ? routedEstimateProvider
          ? `Best route: ${providerDisplayName(routedEstimateProvider)}`
          : "Best partner route"
        : providerDisplayName(defiProvider)
      : isFixedRate
        ? `${providerDisplayName(cefiProvider)} · Receive amount can be edited`
        : `${providerDisplayName(cefiProvider)} · Receive amount updates automatically`;

  /* ===================================================== */
  /* AUTO-CORRECT INCOMPATIBLE PAIR */
  /* ===================================================== */

  useEffect(() => {
    if (
      !from ||
      !to ||
      loadingPairs ||
      Object.keys(availablePairMap).length === 0
    ) {
      return;
    }

    const stillCompatible = isCompatiblePair({
      from,
      to,
      pairMap: availablePairMap,
    });

    if (stillCompatible) return;

    const nextTo =
      getCompatibleToCurrencies({
        currencies,
        from,
        pairMap: availablePairMap,
      })[0];

    if (nextTo) {
      setTo(nextTo);
      setActiveField("send");
      setReceiveAmount("");
      setFormError("");
      return;
    }

    setTo(null);
    setReceiveAmount("");
  }, [
    from,
    to,
    availablePairMap,
    loadingPairs,
    currencies,
    swapMode,
    defiProvider,
  ]);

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

    const previousFrom = from;
    const previousTo = to;
    const previousSendAmount = sendAmount;
    const previousReceiveAmount = receiveAmount;

    setFrom(previousTo);
    setTo(previousFrom);

    setActiveField("send");
    setSendAmount(
      previousReceiveAmount || previousSendAmount
    );
    setReceiveAmount("");
    setFormError("");

    if (swapMode === "defi") {
      setWalletAddress("");
      clearSourceWallet();
    }
  }

  function handleRateModeChange(nextFixedRate: boolean) {
    setFormError("");
    if (swapMode === "defi") return;
    if (isFixedRate === nextFixedRate) return;
    setIsFixedRate(nextFixedRate);
    setActiveField("send");
    setReceiveAmount("");
  }

  function handleToggleRate() {
    handleRateModeChange(!isFixedRate);
  }

  function handleDefiProviderChange(provider: DefiProvider) {
    setFormError("");
    setBlockedPairs(new Set());
    setActiveField("send");
    setReceiveAmount("");
    setWalletAddress("");
    clearSourceWallet();

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.set("mode", "defi");
    nextSearchParams.set("provider", provider);
    setSearchParams(nextSearchParams);
  }

  function handleCefiProviderChange(provider: CefiProvider) {
    setFormError("");
    setBlockedPairs(new Set());
    setActiveField("send");
    setReceiveAmount("");

    const nextSearchParams = new URLSearchParams(searchParams);
    nextSearchParams.delete("mode");
    if (provider === "changelly") {
      nextSearchParams.delete("provider");
    } else {
      nextSearchParams.set("provider", provider);
    }
    setSearchParams(nextSearchParams);
  }

  async function pasteWalletAddress(
    setAddress: (value: string) => void,
    emptyMessage = "Clipboard is empty."
  ) {
    setFormError("");

    try {
      const value =
        await navigator.clipboard.readText();

      if (!value.trim()) {
        setFormError(emptyMessage);
        return;
      }

      setAddress(value.trim());
    } catch {
      setFormError(
        "Unable to read from clipboard. Paste the address manually."
      );
    }
  }

  async function handlePasteWalletAddress() {
    await pasteWalletAddress(setWalletAddress);
  }

  function clearSourceWallet() {
    setSourceWalletAddress("");
    setConnectedSourceWallet(null);
  }

  /* ===================================================== */
  /* CREATE EXCHANGE */
  /* ===================================================== */

  async function handleCreateExchange() {
    setFormError("");

    if (!from || !to) {
      setFormError(
        "Select both currencies before creating an exchange."
      );
      return;
    }

    if (!effectivePairCompatible) {
      setFormError(
        "This pair is not available for the selected rate mode."
      );
      return;
    }

    if (!providerSelectionReady) {
      setFormError("Please select a supported DeFi or cross-chain pair.");
      return;
    }

    if (!isPositiveAmount(selectedAmount)) {
      setFormError("Enter a valid amount.");
      return;
    }

    if (!rangeValidation.valid) {
      setFormError(
        formatRangeReason(rangeValidation.reason, from.ticker)
      );
      return;
    }

    if (!walletAddress.trim()) {
      setFormError(
        "Enter the recipient wallet address."
      );
      return;
    }

    const recipientAddressError = getRecipientWalletAddressError(to, walletAddress.trim());
    if (swapMode === "defi" && recipientAddressError) {
      setFormError(recipientAddressError);
      return;
    }

    if (swapMode === "defi" && !sourceWalletAddress.trim()) {
      setFormError(
        "Enter the source wallet address."
      );
      return;
    }

    if (swapMode === "cefi" && isFixedRate && !refundAddress.trim()) {
      setFormError(
        "Enter a refund address for fixed-rate exchanges."
      );
      return;
    }

    if (estimate?.unavailable) {
      setFormError(
        "This exchange pair is currently unavailable."
      );
      return;
    }

    try {
      setCreating(true);

      if (swapMode === "defi") {
        const swapAmount = isReverse ? receiveAmount : sendAmount;
        const fromAddress = sourceWalletAddress.trim();
        const toAddress = walletAddress.trim();
        const routeProviderLock =
          defiProvider === "auto" && lockedEstimateProvider
            ? lockedEstimateProvider
            : undefined;
        const prepareWrappedNative = providerRequiresWrappedNativeSource(
          from,
          defiProvider,
          routeProviderLock
        );
        const sourceWalletError = await getSourceWalletReadinessError(
          from,
          swapAmount,
          fromAddress,
          connectedSourceWallet?.walletName,
          connectedSourceWallet?.walletId,
          { prepareWrappedNative }
        );

        if (sourceWalletError) {
          setFormError(sourceWalletError);
          return;
        }

        const freshQuote = await getDefiQuote({
          from,
          to,
          amount: swapAmount,
          provider: defiProvider,
          routeProvider: routeProviderLock,
          routedProvider: routeProviderLock,
          address: toAddress,
          walletAddress: toAddress,
          toAddress,
          fromAddress,
          userAddress: fromAddress,
          refundAddress: fromAddress,
          refund_address: fromAddress,
          preferWrappedSource: prepareWrappedNative,
          prepareWrappedNative,
          publicKey: sourceWalletChain === "solana" ? fromAddress : undefined,
          userSourcePublicKey: sourceWalletChain === "solana" ? fromAddress : undefined,
        });

        if (freshQuote?.unavailable) {
          setFormError(
            String(
              freshQuote.message ||
                "This DeFi route is not available for the selected amount."
            )
          );
          return;
        }

        const freshRangeValidation = validateSendRange({
          sendAmount: swapAmount,
          min: freshQuote?.min,
          max: freshQuote?.max,
        });

        if (!freshRangeValidation.valid) {
          setFormError(
            formatRangeReason(freshRangeValidation.reason, from.ticker)
          );
          return;
        }

        const res = await createDefiSwap({
          from,
          to,
          amount: swapAmount,
          address: toAddress,
          walletAddress: toAddress,
          fromAddress,
          userAddress: fromAddress,
          refundAddress: fromAddress,
          refund_address: fromAddress,
          publicKey: sourceWalletChain === "solana" ? fromAddress : undefined,
          userSourcePublicKey: sourceWalletChain === "solana" ? fromAddress : undefined,
          toAddress,
          quote: freshQuote?.raw || freshQuote,
          provider: defiProvider,
          routeProvider: routeProviderLock,
          routedProvider: routeProviderLock,
          preferWrappedSource: prepareWrappedNative,
          prepareWrappedNative,
        });

        const routeProvider =
          normalizeDefiProvider(String(res.provider || freshQuote?.provider || routeProviderLock || "")) || defiProvider;
        const exchangeId = String(res.id || res.intentId || res.swapId || "defi-created");
        const exchangeSnapshot = {
          ...(res as Exchange),
          id: exchangeId,
          intentId: String(res.intentId || res.id || exchangeId),
          provider: routeProvider,
          sourceWallet: connectedSourceWallet || {
            address: fromAddress,
            chainFamily: sourceWalletChain,
            walletId: "",
            walletName: sourceWalletLabel,
            walletIcon: "",
          },
          type: "defi" as const,
        };

        storeExchangeSnapshot(exchangeSnapshot);
        navigate(`/exchange/${exchangeId}`, {
          state: {
            exchange: exchangeSnapshot,
            mode: "defi",
            provider: routeProvider,
          },
        });
        return;
      }

      const payload = {
        provider: cefiProvider,
        tickerFrom: from.ticker,
        providerTickerFrom: from.providerTicker,
        networkFrom: from.network,

        tickerTo: to.ticker,
        providerTickerTo: to.providerTicker,
        networkTo: to.network,

        amount:
          isReverse
            ? receiveAmount
            : sendAmount,

        fixed: isFixedRate,
        reverse: isReverse,

        customFee: null,

        addressTo: walletAddress.trim(),
        extraIdTo: extraIdTo.trim(),

        userRefundAddress: refundAddress.trim(),
        userRefundExtraId: refundExtraId.trim(),

        rateId: estimate?.rateId,
      };

      const res =
        await createExchange(payload);

      navigate(`/exchange/${res.id}`);
    } catch (error) {
      setFormError(
        error instanceof Error
          ? error.message
          : "Could not create the exchange. Please check the details and try again."
      );
    } finally {
      setCreating(false);
    }
  }

  /* ===================================================== */

  return (
    <div className="min-h-screen bg-[#F7F9FC]">
      <Navbar />

      <section className="mx-auto max-w-[1600px] px-4 pb-14 pt-6 sm:px-6 lg:px-8">
        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.7fr]">
          {/* ===================================================== */}
          {/* LEFT */}
          {/* ===================================================== */}

          <div
            className="
              rounded-[18px]
              border border-[#E5ECF7]
              bg-white p-5
              sm:p-7
            "
          >
            {/* TITLE */}
            <h1
              className="
                text-center text-[28px]
                font-semibold tracking-[-0.03em]
                text-[#0F172A]
                sm:text-[30px]
              "
            >
              Add exchange details
            </h1>

            {/* ===================================================== */}
            {/* SWAP CARD */}
            {/* ===================================================== */}

            <div className="mt-6 space-y-4">
              {/* YOU SEND */}
              <div
                className="
                  overflow-hidden
                  rounded-[18px]
                  border border-[#E6EEF8]
                  bg-[#F3F7FC]
                  transition
                  focus-within:border-[#2563EB]
                  focus-within:bg-white
                "
              >
                <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_230px]">
                  {/* LEFT */}
                  <div className="flex items-center px-5 pt-4 sm:pt-0">
                    <p
                      className="
                        text-[14px]
                        font-semibold
                        text-[#47607D]
                      "
                    >
                      You send
                    </p>
                  </div>

                  {/* CENTER */}
                  <div
                    className="
                      flex flex-col items-end
                      justify-center px-5 py-3
                    "
                  >
                    {loading && activeField === "receive" ? (
                      <AmountSkeleton />
                    ) : (
                      <input
                        value={sendAmount}
                        onChange={(e) =>
                          handleSendAmountChange(e.target.value)
                        }
                        inputMode="decimal"
                        placeholder="0.00"
                        className="
                          w-full bg-transparent
                          text-right text-[22px]
                          font-bold tracking-[-0.04em]
                          text-[#0F172A]
                          outline-none
                          placeholder:text-[#CBD5E1]
                        "
                      />
                    )}

                    {(
                      <p
                        className="
                          mt-1 text-[14px]
                          font-medium text-[#8CA0BA]
                        "
                      >
                        ≈ {sendUsdLabel}
                      </p>
                    )}
                  </div>

                  {/* RIGHT */}
                  <div className="border-t border-[#E1EAF5] px-4 sm:border-l sm:border-t-0">
                    <CurrencySelect
                      value={from}
                      currencies={fromCurrencies}
                      onChange={(value) => {
                        setFormError("");
                        setFrom(value);
                        setActiveField("send");
                        setReceiveAmount("");
                        if (swapMode === "defi") {
                          clearSourceWallet();
                        }
                      }}
                      loading={loadingCurrencies || loadingPairs}
                      preserveOrder={swapMode === "defi"}
                    />
                  </div>
                </div>
              </div>

              {/* ALERTS */}
              {pairsError && !quoteUnavailable && (
                <InlineAlert tone="danger">
                  {pairsError}
                </InlineAlert>
              )}

              {from &&
                to &&
                !effectivePairCompatible &&
                !loadingPairs &&
                !pairsError &&
                !quoteUnavailable && (
                  <InlineAlert tone="danger">
                    This pair is not available for{" "}
                    {isFixedRate ? "fixed" : "floating"} rate.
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

              {!sendAmount &&
                !receiveAmount &&
                hasPositiveRangeMinimum && (
                  <InlineAlert tone="info">
                    Minimum amount: {rangeMinimum}{" "}
                    {from?.ticker?.toUpperCase()}
                  </InlineAlert>
                )}

              {/* RATE ROW */}
              <div className="flex flex-col gap-3 py-1 sm:flex-row sm:items-center sm:justify-between">
                {/* LEFT */}
                <div className="flex items-center gap-3">
                  <button
                    type="button"
                    onClick={handleToggleRate}
                    disabled={loadingPairs || swapMode === "defi"}
                    className={`
                      flex h-10 w-10
                      items-center justify-center
                      rounded-full
                      border
                      transition
                      active:scale-95
                      disabled:cursor-not-allowed
                      disabled:opacity-60

                      ${
                        isFixedRate
                          ? "border-[#2563EB] bg-[#EFF6FF] text-[#2563EB]"
                          : "border-[#E2E8F0] bg-white text-[#64748B] hover:border-[#CBD5E1]"
                      }
                    `}
                    title="Toggle fixed rate"
                  >
                    <ShieldCheck size={16} />
                  </button>

                  <div>
                    <span
                      className="
                        text-[15px]
                        font-semibold
                        text-[#47607D]
                      "
                    >
                      {loadingPairs
                        ? "Loading pairs..."
                        : routeModeLabel}
                    </span>

                    <p className="text-[12px] font-medium text-[#94A3B8]">
                      {routeModeCaption}
                    </p>
                  </div>
                </div>

                {/* RIGHT */}
                <div className="flex w-full items-center gap-2 sm:w-auto">
                  {swapMode === "defi" && (
                    <DefiProviderSelect
                      value={defiProvider}
                      onChange={handleDefiProviderChange}
                      disabled={loadingCurrencies || loadingPairs}
                    />
                  )}

                  {swapMode === "cefi" && (
                    <CefiProviderSelect
                      value={cefiProvider}
                      onChange={handleCefiProviderChange}
                      disabled={loadingCurrencies || loadingPairs}
                    />
                  )}

                  <button
                    type="button"
                    onClick={handleSwap}
                    disabled={!from || !to}
                    className="
                      flex h-10 w-10
                      shrink-0 items-center justify-center
                      rounded-xl
                      bg-[#F1F5F9]
                      text-[#64748B]
                      transition
                      hover:bg-[#E8EEF6]
                      active:scale-95
                      disabled:cursor-not-allowed
                      disabled:opacity-50
                    "
                    title="Swap currencies"
                  >
                    <ArrowUpDown size={18} />
                  </button>
                </div>
              </div>

              {/* YOU GET */}
              <div
                className="
                  overflow-hidden
                  rounded-[18px]
                  border border-[#E6EEF8]
                  bg-[#F3F7FC]
                  transition
                  focus-within:border-[#2563EB]
                  focus-within:bg-white
                "
              >
                <div className="grid grid-cols-1 sm:grid-cols-[140px_1fr_230px]">
                  {/* LEFT */}
                  <div className="flex items-center px-5 pt-4 sm:pt-0">
                    <p
                      className="
                        text-[14px]
                        font-semibold
                        text-[#47607D]
                      "
                    >
                      You get
                    </p>
                  </div>

                  {/* CENTER */}
                  <div
                    className="
                      flex flex-col items-end
                      justify-center px-5 py-3
                    "
                  >
                    {loading && activeField === "send" ? (
                      <AmountSkeleton />
                    ) : (
                      <input
                        value={receiveAmount}
                        onChange={(e) =>
                          handleReceiveAmountChange(e.target.value)
                        }
                        readOnly={!isFixedRate}
                        inputMode="decimal"
                        placeholder={receivePlaceholder}
                        className={`
                          w-full bg-transparent
                          text-right text-[22px]
                          font-bold tracking-[-0.04em]
                          outline-none
                          placeholder:text-[#CBD5E1]

                          ${
                            isFixedRate
                              ? "text-[#0F172A]"
                              : "cursor-not-allowed text-[#94A3B8]"
                          }
                        `}
                      />
                    )}

                    {(
                      <p
                        className="
                          mt-1 text-[14px]
                          font-medium text-[#8CA0BA]
                        "
                      >
                        ≈ {receiveUsdLabel}
                      </p>
                    )}
                  </div>

                  {/* RIGHT */}
                  <div className="border-t border-[#E1EAF5] px-4 sm:border-l sm:border-t-0">
                    <CurrencySelect
                      value={to}
                      currencies={visibleToCurrencies}
                      onChange={(value) => {
                        setFormError("");
                        setTo(value);
                        setActiveField("send");
                        setReceiveAmount("");
                        if (swapMode === "defi") {
                          setWalletAddress("");
                        }
                      }}
                      loading={loadingCurrencies || loadingPairs}
                      preserveOrder={swapMode === "defi"}
                    />
                  </div>
                </div>
              </div>
            </div>

            {/* ===================================================== */}
            {/* WALLET */}
            {/* ===================================================== */}

            <div className="mt-6 border-t border-[#EEF2F7] pt-6">
              <div className="flex items-center justify-between gap-4">
                <h2
                  className="
                    text-[24px]
                    font-semibold
                    tracking-[-0.03em]
                    text-[#0F172A]
                    sm:text-[26px]
                  "
                >
                  {swapMode === "defi" ? "Enter wallet addresses" : "Enter the wallet address"}
                </h2>

                {hasAdvancedFields && (
                  <button
                    type="button"
                    onClick={() =>
                      setShowAdvanced((previous) => !previous)
                    }
                    className={`
                      flex h-10 w-10
                      items-center justify-center
                      rounded-xl
                      transition
                      active:scale-95

                      ${
                        showAdvanced
                          ? "bg-[#EFF6FF] text-[#2563EB]"
                          : "bg-[#F1F5F9] text-[#64748B] hover:bg-[#E8EEF6]"
                      }
                    `}
                    title="Show advanced address fields"
                  >
                    <Plus
                      size={20}
                      className={
                        showAdvanced
                          ? "rotate-45 transition"
                          : "transition"
                      }
                    />
                  </button>
                )}
              </div>

              <div className="mt-7 grid gap-3">
                {swapMode === "defi" && (
                  <SourceWalletConnect
                    address={sourceWalletAddress}
                    walletName={connectedSourceWallet?.walletName}
                    walletIcon={connectedSourceWallet?.walletIcon}
                    sourceLabel={sourceWalletLabel}
                    onConnect={() => {
                      setFormError("");
                      setShowSourceWalletModal(true);
                    }}
                    onDisconnect={clearSourceWallet}
                  />
                )}

                <AddressInput
                  value={walletAddress}
                  ariaLabel="Recipient wallet address"
                  onChange={(value) => {
                    setFormError("");
                    setWalletAddress(value);
                  }}
                  onPaste={handlePasteWalletAddress}
                  placeholder={`The recipient's ${
                    to?.ticker
                      ? to.ticker.toUpperCase()
                      : "wallet"
                  } address`}
                  pasteTitle="Paste recipient address from clipboard"
                />
              </div>

              {showAdvanced && hasAdvancedFields && (
                <div className="mt-4 grid gap-3">
                  <SoftInput
                    value={extraIdTo}
                    onChange={setExtraIdTo}
                    placeholder="Destination tag / memo, if required"
                  />

                  <SoftInput
                    value={refundAddress}
                    onChange={setRefundAddress}
                    placeholder="Refund address, optional"
                  />

                  <SoftInput
                    value={refundExtraId}
                    onChange={setRefundExtraId}
                    placeholder="Refund tag / memo, optional"
                  />
                </div>
              )}

              {formError && (
                <div className="mt-4">
                  <InlineAlert tone="danger">
                    {formError}
                  </InlineAlert>
                </div>
              )}

              {/* BUTTON */}
              <button
                type="button"
                onClick={handleCreateExchange}
                disabled={!canCreateExchange}
                className="
                  mt-6 flex h-[60px]
                  w-full items-center
                  justify-center gap-3
                  rounded-[18px]
                  bg-[#2563EB]
                  text-[22px]
                  font-semibold text-white
                  transition
                  hover:bg-[#1D4ED8]
                  active:scale-[0.99]
                  disabled:cursor-not-allowed
                  disabled:bg-[#CBD5E1]
                  sm:text-[24px]
                "
              >
                {creating && (
                  <Loader2
                    size={22}
                    className="animate-spin"
                  />
                )}

                {creating
                  ? "Creating..."
                  : "Create an exchange"}
              </button>
            </div>
          </div>

          {/* ===================================================== */}
          {/* RIGHT */}
          {/* ===================================================== */}

          <div className="space-y-6">
            {/* STEPS */}
            <div
              className="
                rounded-[18px]
                border border-[#E5ECF7]
                bg-white p-6
              "
            >
              <div className="mb-5 flex items-center justify-between">
                <h3 className="text-[18px] font-semibold text-[#0F172A]">
                  Exchange steps
                </h3>

                <ChevronDown
                  size={18}
                  className="text-[#94A3B8]"
                />
              </div>

              <div className="space-y-1">
                <StepItem
                  active
                  number="1"
                  title="Exchange Created"
                  text=""
                />

                <StepItem
                  number="2"
                  title={`Send ${
                    from?.ticker?.toUpperCase() || "crypto"
                  }`}
                  text={`Send the exact amount of ${
                    from?.ticker?.toUpperCase() || "crypto"
                  } to the address shown on the next page.`}
                />

                <StepItem
                  number="3"
                  title="Confirmations"
                  text="Wait for the required number of network confirmations."
                />

                <StepItem
                  number="4"
                  title="Exchanging"
                  text={`We will exchange ${
                    from?.ticker?.toUpperCase() || "crypto"
                  } to ${
                    to?.ticker?.toUpperCase() || "crypto"
                  }.`}
                />

                <StepItem
                  number="5"
                  title="Complete"
                  text={`${
                    to?.ticker?.toUpperCase() || "Funds"
                  } will be sent to your wallet.`}
                />
              </div>
            </div>

            {/* SUMMARY */}
            <div
              className="
                rounded-[20px]
                border border-[#E5ECF7]
                bg-white p-6
              "
            >
              <h3 className="text-[18px] font-semibold text-[#0F172A]">
                Summary
              </h3>

              <div className="mt-4 space-y-3 text-[14px] font-medium">
                <SummaryRow
                  label="Pair"
                  value={`${
                    from?.ticker?.toUpperCase() || "-"
                  } → ${
                    to?.ticker?.toUpperCase() || "-"
                  }`}
                />

                <SummaryRow
                  label="Partner"
                  value={
                    swapMode === "defi"
                      ? defiProvider === "auto"
                        ? routedEstimateProvider
                          ? providerDisplayName(routedEstimateProvider)
                          : "Best partner route"
                        : providerDisplayName(defiProvider)
                      : "Changelly"
                  }
                />

                <SummaryRow
                  label="Rate type"
                  value={
                    swapMode === "defi" ? "DeFi & Cross-Chain" : isFixedRate ? "Fixed" : "Floating"
                  }
                />

                <SummaryRow
                  label="Send"
                  value={`${sendAmount || "0"} ${
                    from?.ticker?.toUpperCase() || ""
                  }`}
                />

                <SummaryRow
                  label="Receive"
                  value={summaryReceiveValue}
                />
              </div>
            </div>
          </div>
        </div>
      </section>

      <WalletConnectModal
        open={showSourceWalletModal}
        chainFamily={sourceWalletChain}
        sourceLabel={sourceWalletLabel}
        onClose={() => setShowSourceWalletModal(false)}
        onConnect={(wallet) => {
          setSourceWalletAddress(wallet.address);
          setConnectedSourceWallet(wallet);
        }}
      />

      <Footer />
    </div>
  );
}

/* ===================================================== */

function AmountSkeleton() {
  return (
    <div className="flex w-full justify-end">
      <div
        className="
          h-[30px] w-[120px]
          animate-pulse
          rounded-lg
          bg-[#E2E8F0]
        "
      />
    </div>
  );
}

function InlineAlert({
  tone,
  children,
}: {
  tone: "danger" | "warning" | "info";
  children: React.ReactNode;
}) {
  const styles = {
    danger: "border-red-200 bg-red-50 text-red-600",
    warning: "border-orange-200 bg-orange-50 text-orange-600",
    info: "border-blue-200 bg-blue-50 text-blue-600",
  };

  return (
    <div
      className={`
        flex items-start gap-2
        rounded-xl border px-4 py-3
        text-sm font-medium
        ${styles[tone]}
      `}
    >
      <AlertCircle
        size={16}
        className="mt-[2px] shrink-0"
      />

      <span>{children}</span>
    </div>
  );
}

/* ===================================================== */

function SoftInput({
  value,
  onChange,
  placeholder,
}: {
  value: string;
  onChange: (value: string) => void;
  placeholder: string;
}) {
  return (
    <input
      value={value}
      onChange={(e) => onChange(e.target.value)}
      placeholder={placeholder}
      className="
        h-12 w-full
        rounded-[14px]
        border border-[#E6EEF8]
        bg-[#F8FAFC]
        px-4
        text-[15px]
        font-medium
        text-[#0F172A]
        outline-none
        transition
        placeholder:text-[#94A3B8]
        focus:border-[#2563EB]
        focus:bg-white
      "
    />
  );
}

/* ===================================================== */

function SourceWalletConnect({
  address,
  walletName,
  walletIcon,
  sourceLabel,
  onConnect,
  onDisconnect,
}: {
  address: string;
  walletName?: string;
  walletIcon?: string;
  sourceLabel: string;
  onConnect: () => void;
  onDisconnect: () => void;
}) {
  if (!address) {
    return (
      <button
        type="button"
        onClick={onConnect}
        className="
          flex h-[58px] w-full
          items-center justify-center
          rounded-[18px]
          bg-[#64AF4B]
          text-[17px]
          font-semibold text-white
          transition
          hover:bg-[#589D43]
          active:scale-[0.99]
        "
      >
        Connect Wallet
      </button>
    );
  }

  return (
    <div
      className="
        rounded-[18px]
        border border-[#DCE8D9]
        bg-[#F4FAF1]
        px-5 py-4
      "
    >
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 items-center gap-3">
          {walletIcon && (
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#DCE8D9] bg-white">
              <img src={walletIcon} alt="" className="h-7 w-7 object-contain" />
            </span>
          )}

          <div className="min-w-0">
            <p className="text-[13px] font-semibold text-[#5E7B55]">
              {sourceLabel} sender wallet
            </p>
            <p className="mt-1 truncate text-[16px] font-semibold text-[#0F172A]">
              {walletName ? `${walletName} - ` : ""}
              {shortAddress(address)}
            </p>
          </div>
        </div>

        <div className="flex shrink-0 gap-2">
          <button
            type="button"
            onClick={onConnect}
            className="
              h-10 rounded-xl
              bg-white px-4
              text-[14px] font-semibold
              text-[#3F7D33]
              transition hover:bg-[#EEF8EA]
              active:scale-95
            "
          >
            Change
          </button>

          <button
            type="button"
            onClick={onDisconnect}
            className="
              h-10 rounded-xl
              bg-white px-4
              text-[14px] font-semibold
              text-[#64748B]
              transition hover:bg-[#F8FAFC]
              active:scale-95
            "
          >
            Disconnect
          </button>
        </div>
      </div>
    </div>
  );
}

/* ===================================================== */

function AddressInput({
  value,
  ariaLabel,
  onChange,
  onPaste,
  placeholder,
  pasteTitle,
}: {
  value: string;
  ariaLabel: string;
  onChange: (value: string) => void;
  onPaste: () => void;
  placeholder: string;
  pasteTitle: string;
}) {
  return (
    <div
      className="
        overflow-hidden
        rounded-[18px]
        border border-[#E6EEF8]
        bg-[#F3F7FC]
        transition
        focus-within:border-[#2563EB]
        focus-within:bg-white
      "
    >
      <div
        className="
          flex items-center
          justify-between
          gap-3
          px-5 py-3
        "
      >
        <input
          value={value}
          aria-label={ariaLabel}
          onChange={(e) => onChange(e.target.value)}
          placeholder={placeholder}
          className="
            w-full bg-transparent
            text-[16px]
            font-medium text-[#0F172A]
            outline-none
            placeholder:text-[#94A3B8]
          "
        />

        <button
          type="button"
          onClick={onPaste}
          className="
            flex h-10 w-10
            shrink-0 items-center justify-center
            rounded-xl bg-white
            text-[#64748B]
            transition
            hover:bg-[#F8FAFC]
            active:scale-95
          "
          title={pasteTitle}
        >
          <QrCode size={22} />
        </button>
      </div>
    </div>
  );
}

/* ===================================================== */

const ERC20_BALANCE_OF_SELECTOR = "0x70a08231";
const WRAPPED_NATIVE_DEPOSIT_SELECTOR = "0xd0e30db0";

type EvmNetworkConfig = {
  chainId: string;
  label: string;
  nativeCurrency: {
    name: string;
    symbol: string;
    decimals: number;
  };
  rpcUrls: string[];
  blockExplorerUrls: string[];
};

const evmNetworkByKey: Record<string, EvmNetworkConfig> = {
  arb: { chainId: "0xa4b1", label: "Arbitrum One", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://arb1.arbitrum.io/rpc"], blockExplorerUrls: ["https://arbiscan.io"] },
  arbitrum: { chainId: "0xa4b1", label: "Arbitrum One", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://arb1.arbitrum.io/rpc"], blockExplorerUrls: ["https://arbiscan.io"] },
  avax: { chainId: "0xa86a", label: "Avalanche C-Chain", nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 }, rpcUrls: ["https://api.avax.network/ext/bc/C/rpc"], blockExplorerUrls: ["https://snowtrace.io"] },
  avaxc: { chainId: "0xa86a", label: "Avalanche C-Chain", nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 }, rpcUrls: ["https://api.avax.network/ext/bc/C/rpc"], blockExplorerUrls: ["https://snowtrace.io"] },
  avalanche: { chainId: "0xa86a", label: "Avalanche C-Chain", nativeCurrency: { name: "Avalanche", symbol: "AVAX", decimals: 18 }, rpcUrls: ["https://api.avax.network/ext/bc/C/rpc"], blockExplorerUrls: ["https://snowtrace.io"] },
  base: { chainId: "0x2105", label: "Base", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://mainnet.base.org"], blockExplorerUrls: ["https://basescan.org"] },
  bnb: { chainId: "0x38", label: "BNB Smart Chain", nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 }, rpcUrls: ["https://bsc-dataseed.binance.org"], blockExplorerUrls: ["https://bscscan.com"] },
  bsc: { chainId: "0x38", label: "BNB Smart Chain", nativeCurrency: { name: "BNB", symbol: "BNB", decimals: 18 }, rpcUrls: ["https://bsc-dataseed.binance.org"], blockExplorerUrls: ["https://bscscan.com"] },
  celo: { chainId: "0xa4ec", label: "Celo", nativeCurrency: { name: "CELO", symbol: "CELO", decimals: 18 }, rpcUrls: ["https://forno.celo.org"], blockExplorerUrls: ["https://celoscan.io"] },
  cronos: { chainId: "0x19", label: "Cronos", nativeCurrency: { name: "Cronos", symbol: "CRO", decimals: 18 }, rpcUrls: ["https://evm.cronos.org"], blockExplorerUrls: ["https://cronoscan.com"] },
  eth: { chainId: "0x1", label: "Ethereum", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://ethereum-rpc.publicnode.com"], blockExplorerUrls: ["https://etherscan.io"] },
  ethereum: { chainId: "0x1", label: "Ethereum", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://ethereum-rpc.publicnode.com"], blockExplorerUrls: ["https://etherscan.io"] },
  ftm: { chainId: "0xfa", label: "Fantom", nativeCurrency: { name: "Fantom", symbol: "FTM", decimals: 18 }, rpcUrls: ["https://rpcapi.fantom.network"], blockExplorerUrls: ["https://ftmscan.com"] },
  fantom: { chainId: "0xfa", label: "Fantom", nativeCurrency: { name: "Fantom", symbol: "FTM", decimals: 18 }, rpcUrls: ["https://rpcapi.fantom.network"], blockExplorerUrls: ["https://ftmscan.com"] },
  gnosis: { chainId: "0x64", label: "Gnosis Chain", nativeCurrency: { name: "xDAI", symbol: "XDAI", decimals: 18 }, rpcUrls: ["https://rpc.gnosischain.com"], blockExplorerUrls: ["https://gnosisscan.io"] },
  kava: { chainId: "0x8ae", label: "Kava EVM", nativeCurrency: { name: "Kava", symbol: "KAVA", decimals: 18 }, rpcUrls: ["https://evm.kava.io"], blockExplorerUrls: ["https://kavascan.com"] },
  kavaevm: { chainId: "0x8ae", label: "Kava EVM", nativeCurrency: { name: "Kava", symbol: "KAVA", decimals: 18 }, rpcUrls: ["https://evm.kava.io"], blockExplorerUrls: ["https://kavascan.com"] },
  linea: { chainId: "0xe708", label: "Linea", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://rpc.linea.build"], blockExplorerUrls: ["https://lineascan.build"] },
  matic: { chainId: "0x89", label: "Polygon", nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 }, rpcUrls: ["https://polygon-rpc.com"], blockExplorerUrls: ["https://polygonscan.com"] },
  optimism: { chainId: "0xa", label: "Optimism", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://mainnet.optimism.io"], blockExplorerUrls: ["https://optimistic.etherscan.io"] },
  op: { chainId: "0xa", label: "Optimism", nativeCurrency: { name: "Ether", symbol: "ETH", decimals: 18 }, rpcUrls: ["https://mainnet.optimism.io"], blockExplorerUrls: ["https://optimistic.etherscan.io"] },
  polygon: { chainId: "0x89", label: "Polygon", nativeCurrency: { name: "POL", symbol: "POL", decimals: 18 }, rpcUrls: ["https://polygon-rpc.com"], blockExplorerUrls: ["https://polygonscan.com"] },
  xdc: { chainId: "0x32", label: "XDC Network", nativeCurrency: { name: "XDC", symbol: "XDC", decimals: 18 }, rpcUrls: ["https://erpc.xinfin.network"], blockExplorerUrls: ["https://xdcscan.io"] },
  xinfin: { chainId: "0x32", label: "XDC Network", nativeCurrency: { name: "XDC", symbol: "XDC", decimals: 18 }, rpcUrls: ["https://erpc.xinfin.network"], blockExplorerUrls: ["https://xdcscan.io"] },
};

const nativeEvmTickersByNetwork: Record<string, string[]> = {
  arb: ["eth"],
  arbitrum: ["eth"],
  avax: ["avax"],
  avaxc: ["avax"],
  avalanche: ["avax"],
  base: ["eth"],
  bnb: ["bnb"],
  bsc: ["bnb"],
  celo: ["celo"],
  cronos: ["cro"],
  eth: ["eth"],
  ethereum: ["eth"],
  ftm: ["ftm"],
  fantom: ["ftm"],
  gnosis: ["xdai"],
  kava: ["kava"],
  kavaevm: ["kava"],
  linea: ["eth"],
  matic: ["pol", "matic"],
  optimism: ["eth"],
  op: ["eth"],
  polygon: ["pol", "matic"],
};

function getBrowserEthereumProvider(walletId = "") {
  return getEvmProviderForWallet(walletId, { allowGenericFallback: !walletId });
}

function normalizeChainId(value: unknown) {
  if (typeof value === "number") return `0x${value.toString(16)}`;
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";
  return text.startsWith("0x")
    ? `0x${BigInt(text).toString(16)}`
    : `0x${BigInt(Number(text)).toString(16)}`;
}

async function addEvmNetwork(provider: EvmBrowserProvider, network: EvmNetworkConfig) {
  if (!provider.request) return false;

  await provider.request({
    method: "wallet_addEthereumChain",
    params: [
      {
        chainId: network.chainId,
        chainName: network.label,
        nativeCurrency: network.nativeCurrency,
        rpcUrls: network.rpcUrls,
        blockExplorerUrls: network.blockExplorerUrls,
      },
    ],
  });

  const currentChainId = normalizeChainId(await provider.request({ method: "eth_chainId" }).catch(() => ""));
  return currentChainId === network.chainId;
}

function evmNetworkForCurrency(currency: Currency | null) {
  const keys = [
    currency?.network,
    currency?.ticker,
    currency?.raw?.network,
    currency?.raw?.code,
  ].map((value) => String(value || "").trim().toLowerCase());

  return keys.map((key) => evmNetworkByKey[key]).find(Boolean);
}

function isNativeEvmCurrency(currency: Currency | null) {
  if (!currency) return false;

  const network = String(currency.network || currency.ticker || "").toLowerCase();
  const ticker = String(currency.ticker || "").toLowerCase();
  const nativeTickers = nativeEvmTickersByNetwork[network] || [];
  const contractAddress = String(
    currency.contractAddress || currency.raw?.contract_address || ""
  ).trim();

  return !contractAddress && nativeTickers.includes(ticker);
}

function providerRequiresWrappedNativeSource(
  currency: Currency | null,
  provider: DefiProvider,
  routedProvider?: DefiProvider | ""
) {
  const activeProvider = routedProvider || provider;

  return (
    activeProvider === "changellydefi" &&
    isNativeEvmCurrency(currency) &&
    isEvmAddress(wrappedNativeAddress(currency))
  );
}

function decimalToUnits(value: string, decimals: number) {
  const text = value.trim();
  if (!/^(\d+(\.\d*)?|\.\d+)$/.test(text)) return null;

  const [wholeRaw = "0", fractionRaw = ""] = text.split(".");
  const extraFraction = fractionRaw.slice(decimals);
  if (/[1-9]/.test(extraFraction)) return null;

  const whole = wholeRaw || "0";
  const fraction = fractionRaw.padEnd(decimals, "0").slice(0, decimals);
  return BigInt(`${whole}${fraction}`.replace(/^0+/, "") || "0");
}

function formatUnits(units: bigint, decimals: number) {
  const scale = 10n ** BigInt(decimals);
  const whole = units / scale;
  const fraction = (units % scale).toString().padStart(decimals, "0").replace(/0+$/, "");
  return fraction ? `${whole}.${fraction.slice(0, 6)}` : whole.toString();
}

function stringRawField(currency: Currency | null, key: string) {
  const value = currency?.raw?.[key];
  return typeof value === "string" ? value.trim() : "";
}

function wrappedNativeAddress(currency: Currency | null) {
  return (
    stringRawField(currency, "wrapped_token_address") ||
    stringRawField(currency, "wrappedTokenAddress")
  );
}

function wrappedNativeTicker(currency: Currency | null) {
  const explicit =
    stringRawField(currency, "wrapped_token_code") ||
    stringRawField(currency, "wrappedTokenCode") ||
    stringRawField(currency, "wrapped_symbol") ||
    stringRawField(currency, "wrappedSymbol");

  if (explicit) return explicit.toUpperCase();

  const ticker = String(currency?.ticker || "token").toUpperCase();
  return ticker.startsWith("W") ? ticker : `W${ticker}`;
}

function isEvmAddress(value: string) {
  return /^0x[0-9a-fA-F]{40}$/.test(value.trim());
}

function evmAddressCallParam(address: string) {
  return address.trim().replace(/^0x/i, "").padStart(64, "0");
}

function rpcQuantity(value: bigint) {
  return `0x${value.toString(16)}`;
}

function bigintFromRpcQuantity(value: unknown) {
  const text = String(value || "0x0").trim();
  try {
    return BigInt(text || "0x0");
  } catch {
    return 0n;
  }
}

async function readErc20Balance(
  provider: EvmBrowserProvider,
  tokenAddress: string,
  ownerAddress: string
) {
  const result = await provider.request?.({
    method: "eth_call",
    params: [
      {
        to: tokenAddress,
        data: `${ERC20_BALANCE_OF_SELECTOR}${evmAddressCallParam(ownerAddress)}`,
      },
      "latest",
    ],
  });

  return bigintFromRpcQuantity(result);
}

async function waitForEvmReceipt(provider: EvmBrowserProvider, hash: string) {
  for (let attempt = 0; attempt < 45; attempt += 1) {
    const receipt = await provider.request?.({
      method: "eth_getTransactionReceipt",
      params: [hash],
    }).catch(() => undefined);

    if (receipt && typeof receipt === "object") {
      const status = String((receipt as { status?: unknown }).status || "").toLowerCase();
      if (!status || status === "0x1") return true;
      return false;
    }

    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }

  return false;
}

function firstEvmAccount(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;

  if (Array.isArray(value)) {
    for (const item of value) {
      const address = firstEvmAccount(item);
      if (address) return address;
    }

    return "";
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return firstEvmAccount(record.address || record.selectedAddress || record.accounts);
  }

  return "";
}

async function getSourceWalletReadinessError(
  currency: Currency | null,
  amount: string,
  address: string,
  walletName = "your wallet",
  walletId = "",
  options: { prepareWrappedNative?: boolean } = {}
) {
  if (walletChainFamily(currency) !== "evm") return "";

  await waitForEip6963Providers();
  const provider = getBrowserEthereumProvider(walletId);
  if (!provider?.request) {
    return `Reconnect ${walletName} before creating this DeFi or cross-chain intent.`;
  }

  const connectedAccount = firstEvmAccount(
    await provider.request({ method: "eth_accounts" }).catch(() => undefined)
  );

  if (
    connectedAccount &&
    connectedAccount.toLowerCase() !== address.toLowerCase()
  ) {
    return `${walletName} is connected to ${shortAddress(connectedAccount)}. Switch it to ${shortAddress(address)} before creating this DeFi or cross-chain intent.`;
  }

  const expectedNetwork = evmNetworkForCurrency(currency);

  if (expectedNetwork) {
    const currentChainId = normalizeChainId(
      await provider.request({ method: "eth_chainId" })
    );

    if (currentChainId !== expectedNetwork.chainId) {
      try {
        await provider.request({
          method: "wallet_switchEthereumChain",
          params: [{ chainId: expectedNetwork.chainId }],
        });
      } catch {
        const added = await addEvmNetwork(provider, expectedNetwork).catch(() => false);
        if (added) return "";

        return `Switch ${walletName} to ${expectedNetwork.label} before creating this DeFi or cross-chain intent.`;
      }
    }
  }

  if (!isNativeEvmCurrency(currency)) return "";

  const decimals = Number(currency?.decimals ?? currency?.raw?.decimals ?? 18);
  const requiredUnits = decimalToUnits(amount, Number.isFinite(decimals) ? decimals : 18);
  if (requiredUnits === null) return "";
  const ticker = currency?.ticker?.toUpperCase() || "native token";
  const network = expectedNetwork?.label || currency?.network || "the selected network";

  try {
    const balanceHex = await provider.request({
      method: "eth_getBalance",
      params: [address, "latest"],
    });
    const balance = BigInt(String(balanceHex || "0x0"));
    const wrappedAddress = wrappedNativeAddress(currency);

    if (options.prepareWrappedNative && wrappedAddress && isEvmAddress(wrappedAddress)) {
      const wrappedTicker = wrappedNativeTicker(currency);
      const wrappedBalance = await readErc20Balance(provider, wrappedAddress, address);

      if (wrappedBalance >= requiredUnits) {
        if (balance === 0n) {
          return `Keep some ${ticker} in ${walletName} for gas before creating this DeFi or cross-chain route.`;
        }

        return "";
      }

      const missingWrappedUnits = requiredUnits - wrappedBalance;
      if (balance <= missingWrappedUnits) {
        return `Insufficient ${ticker} balance in ${walletName}. This route needs ${formatUnits(requiredUnits, decimals)} ${wrappedTicker}, and wrapping the missing amount also requires ${ticker} for gas on ${network}. Current wallet balance is ${formatUnits(balance, decimals)} ${ticker}.`;
      }

      const confirmed = window.confirm(
        `This route requires ${wrappedTicker}. Wrap ${formatUnits(missingWrappedUnits, decimals)} ${ticker} into ${wrappedTicker} in ${walletName} before creating the exchange?`
      );

      if (!confirmed) {
        return `This route requires ${wrappedTicker}. Wrap ${ticker} into ${wrappedTicker}, then create the exchange again.`;
      }

      const wrapTransaction = {
        from: address,
        to: wrappedAddress,
        value: rpcQuantity(missingWrappedUnits),
        data: WRAPPED_NATIVE_DEPOSIT_SELECTOR,
      };
      const [estimatedGas, gasPrice] = await Promise.all([
        provider.request({ method: "eth_estimateGas", params: [wrapTransaction] }).catch(() => undefined),
        provider.request({ method: "eth_gasPrice" }).catch(() => undefined),
      ]);
      const gasUnits = bigintFromRpcQuantity(estimatedGas);
      const gasPriceUnits = bigintFromRpcQuantity(gasPrice);

      if (gasUnits > 0n && gasPriceUnits > 0n) {
        const estimatedGasCost = gasUnits * gasPriceUnits;
        if (balance - missingWrappedUnits <= estimatedGasCost) {
          return `Insufficient ${ticker} balance in ${walletName}. Keep extra ${ticker} for gas after wrapping ${formatUnits(missingWrappedUnits, decimals)} ${ticker} into ${wrappedTicker}.`;
        }
      }

      const txHash = String(
        await provider.request({
          method: "eth_sendTransaction",
          params: [wrapTransaction],
        }) || ""
      );
      const confirmedReceipt = await waitForEvmReceipt(provider, txHash);

      if (!confirmedReceipt) {
        return `The ${wrappedTicker} wrap transaction was submitted but is not confirmed yet. Wait for it to confirm, then create the exchange again.`;
      }

      const updatedWrappedBalance = await readErc20Balance(provider, wrappedAddress, address);
      if (updatedWrappedBalance < requiredUnits) {
        return `${walletName} still does not have enough ${wrappedTicker}. Current ${wrappedTicker} balance is ${formatUnits(updatedWrappedBalance, decimals)}.`;
      }

      return "";
    }

    if (balance < requiredUnits) {
      return `Insufficient ${ticker} balance in ${walletName}. You need at least ${amount} ${ticker} plus network gas on ${network}. Current wallet balance is ${formatUnits(balance, decimals)} ${ticker}.`;
    }
  } catch {
    return `Could not verify ${walletName}'s balance. Reconnect the wallet and try again.`;
  }

  return "";
}

/* ===================================================== */

const exchangeSnapshotKey = (id: string) => `wegoexchange:exchange:${id}`;

function storeExchangeSnapshot(exchange: Exchange | null) {
  const id = exchange?.intentId || exchange?.id;
  if (!id || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(exchangeSnapshotKey(id), JSON.stringify(exchange));
  } catch {
    // The backend and status endpoint remain authoritative if browser storage is unavailable.
  }
}

/* ===================================================== */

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

function normalizeCefiProvider(provider?: string): CefiProvider | "" {
  const normalized = String(provider || "").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

  if (normalized === "kucoin" || normalized === "ku_coin") return "kucoin";
  if (normalized === "changelly" || normalized === "cefi" || normalized === "") return "changelly";
  return "";
}

function providerDisplayName(provider: DefiProvider | CefiProvider) {
  if (provider === "changelly") return "Changelly";
  if (provider === "kucoin") return "KuCoin";
  if (provider === "auto") return "Best partner route";
  if (provider === "changellydefi") return "Changelly DeFi";
  if (provider === "omnibridge") return "SWFT Blockchain (OmniBridge)";
  if (provider === "bridgers") return "SWFT Blockchain (Bridgers)";
  if (provider === "sushi") return "Sushi Swap";
  if (provider === "sideshift") return "SideShift";
  if (provider === "gmx") return "GMX";
  if (provider === "xswap") return "XSwap";
  return "Best partner route";
}

/* ===================================================== */

function CefiProviderSelect({
  value,
  onChange,
  disabled,
}: {
  value: CefiProvider;
  onChange: (provider: CefiProvider) => void;
  disabled?: boolean;
}) {
  return (
    <div className="flex rounded-xl border border-[#E2E8F0] bg-white p-1">
      {(["changelly", "kucoin"] as CefiProvider[]).map((provider) => (
        <button
          key={provider}
          type="button"
          disabled={disabled}
          onClick={() => onChange(provider)}
          className={`
            rounded-lg px-3 py-2 text-[12px] font-semibold transition
            disabled:cursor-not-allowed disabled:opacity-60
            ${
              value === provider
                ? "bg-[#2563EB] text-white"
                : "text-[#64748B] hover:bg-[#F1F5F9]"
            }
          `}
        >
          {providerDisplayName(provider)}
        </button>
      ))}
    </div>
  );
}

/* ===================================================== */

function shortAddress(address: string) {
  if (address.length <= 14) return address;
  return `${address.slice(0, 6)}...${address.slice(-6)}`;
}

/* ===================================================== */

function walletChainFamily(currency: Currency | null): WalletChainFamily {
  const ticker = (currency?.ticker || "").toLowerCase();
  const network = (currency?.network || "").toLowerCase();
  const chainId = currency?.chainId;

  if (["sol", "solana", "spl"].includes(ticker) || ["sol", "solana", "spl"].includes(network)) {
    return "solana";
  }

  if (["btc", "bitcoin"].includes(ticker) || ["btc", "bitcoin"].includes(network)) {
    return "bitcoin";
  }

  if (["trx", "tron", "trc20"].includes(ticker) || ["trx", "tron", "trc20"].includes(network)) {
    return "tron";
  }

  if (chainId !== undefined && chainId !== null && Number(chainId) === 173) {
    return "solana";
  }

  return "evm";
}

function getRecipientWalletAddressError(currency: Currency | null, address: string) {
  const value = address.trim();
  if (!value) return "Enter the recipient wallet address.";

  const chainFamily = walletChainFamily(currency);
  const ticker = currency?.ticker?.toUpperCase() || "receive token";
  const chainLabel = recipientChainLabel(currency, chainFamily);

  if (chainFamily === "evm") {
    return isEvmAddress(value) ? "" : `Enter a valid ${chainLabel} recipient address for ${ticker}.`;
  }

  if (chainFamily === "solana") {
    return isSolanaAddress(value) ? "" : `Enter a valid Solana recipient address for ${ticker}.`;
  }

  if (chainFamily === "tron") {
    return isTronAddress(value) ? "" : `Enter a valid Tron recipient address for ${ticker}.`;
  }

  if (chainFamily === "bitcoin") {
    return isBitcoinAddress(value) ? "" : `Enter a valid Bitcoin recipient address for ${ticker}.`;
  }

  return "";
}

function recipientChainLabel(currency: Currency | null, chainFamily: WalletChainFamily) {
  const network = String(currency?.network || currency?.chainId || "").trim();
  if (chainFamily === "evm") return evmNetworkForCurrency(currency)?.label || network || "EVM";
  if (chainFamily === "solana") return "Solana";
  if (chainFamily === "tron") return "Tron";
  if (chainFamily === "bitcoin") return "Bitcoin";
  return network || "recipient chain";
}

function isSolanaAddress(value: string) {
  return /^[1-9A-HJ-NP-Za-km-z]{32,44}$/.test(value.trim());
}

function isTronAddress(value: string) {
  return /^T[1-9A-HJ-NP-Za-km-z]{33}$/.test(value.trim());
}

function isBitcoinAddress(value: string) {
  const text = value.trim();
  return /^(bc1|tb1)[a-z0-9]{25,90}$/i.test(text) || /^[13][1-9A-HJ-NP-Za-km-z]{25,34}$/.test(text);
}

/* ===================================================== */

function SummaryRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-4">
      <span className="text-[#64748B]">
        {label}
      </span>

      <span className="text-right text-[#0F172A]">
        {value}
      </span>
    </div>
  );
}

/* ===================================================== */

function StepItem({
  active,
  number,
  title,
  text,
}: {
  active?: boolean;
  number: string;
  title: string;
  text: string;
}) {
  return (
    <div className="flex gap-3">
      <div className="flex flex-col items-center">
        <div
          className={`
            flex h-8 w-8
            items-center justify-center
            rounded-full text-[14px]
            font-semibold
            transition

            ${
              active
                ? "bg-[#2563EB] text-white"
                : "bg-[#F1F5F9] text-[#64748B]"
            }
          `}
        >
          {number}
        </div>

        {number !== "5" && (
          <div className="mt-2 h-8 w-[2px] bg-[#EEF2F7]" />
        )}
      </div>

      <div className="pb-1">
        <h4
          className="
            mt-1 text-[16px]
            font-semibold text-[#0F172A]
          "
        >
          {title}
        </h4>

        {!active && (
          <p
            className="
              max-w-[320px]
              text-[13px]
              leading-6 text-[#64748B]
            "
          >
            {text}
          </p>
        )}
      </div>
    </div>
  );
}
