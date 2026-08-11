import {
  ArrowLeft,
  AlertCircle,
  Loader2,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import type { Transaction, VersionedTransaction } from "@solana/web3.js";

import { useLocation, useNavigate, useParams } from "react-router-dom";

import Navbar from "../components/Navbar";
import Footer from "../components/Footer";

import { useEffect, useMemo, useRef, useState } from "react";

import {
  addDefiApproval,
  getDefiIntent,
  getExchange,
  getSolanaLatestBlockhash,
} from "../api/client";
import type { DefiProvider, Exchange } from "../types";
import { getEvmProviderForWallet, waitForEip6963Providers } from "../utils/walletProviders";

export default function ExchangePage() {

  const navigate = useNavigate();
  const location = useLocation();
  const { id } = useParams();
  const routeState = location.state as
    | { exchange?: Exchange; mode?: "defi" | "cefi"; provider?: DefiProvider }
    | null;

  const [exchange, setExchange] = useState<Exchange | null>(() =>
    routeState?.exchange || loadStoredExchangeSnapshot(id)
  );
  const latestExchangeRef = useRef<Exchange | null>(exchange);
  const approvalSyncRef = useRef("");
  const sushiReceiptTrackRef = useRef("");
  const mountedRef = useRef(true);
  const [loading, setLoading] = useState(true);
  const [statusError, setStatusError] = useState("");
  const [approvalError, setApprovalError] = useState("");
  const [approving, setApproving] = useState(false);
  const isUuidExchange = Boolean(id && isUuid(id));
  const providerFromExchangeId = normalizeDefiProviderFromExchangeId(id);
  const isDefiExchange =
    routeState?.mode === "defi" ||
    exchange?.type === "defi" ||
    isUuidExchange ||
    Boolean(providerFromExchangeId);
  const defiProvider =
    normalizeDefiProvider(routeState?.provider) ||
    normalizeDefiProvider(exchange?.provider) ||
    providerFromExchangeId ||
    "auto";

  /* ========================================= */
  /* POLLING */
  /* ========================================= */

  useEffect(() => {
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!id) return;

    const fetchExchange = async () => {
      try {
        const res = isDefiExchange
          ? await getDefiIntent(id, defiProvider, {
              sourceAddress: latestExchangeRef.current?.sourceWallet?.address || "",
              routeProvider: defiProvider,
              routedProvider: defiProvider,
              routeAdapter: routeAdapterForExchange(latestExchangeRef.current),
              txHash: latestExchangeRef.current?.hashIn || latestExchangeRef.current?.approvalHash || "",
              hashIn: latestExchangeRef.current?.hashIn || "",
              approvalHash: latestExchangeRef.current?.approvalHash || "",
              hashOut: latestExchangeRef.current?.hashOut || "",
              amountFrom: latestExchangeRef.current?.amountFrom || "",
              amountTo: latestExchangeRef.current?.amountTo || "",
              tickerFrom: latestExchangeRef.current?.tickerFrom || "",
              tickerTo: latestExchangeRef.current?.tickerTo || "",
              networkFrom: latestExchangeRef.current?.networkFrom || "",
              networkTo: latestExchangeRef.current?.networkTo || "",
            })
          : await getExchange(id);

        const nextExchange = isDefiExchange
          ? mergeExchangeSnapshots(res, latestExchangeRef.current)
          : res;

        latestExchangeRef.current = nextExchange;
        setExchange(nextExchange);
        setStatusError(exchangeStatusMessage(nextExchange));
        if (
          isDefiExchange &&
          (statusRank(nextExchange?.status) >= statusRank("confirming") ||
            nextExchange?.hashIn ||
            nextExchange?.hashOut)
        ) {
          setApprovalError("");
        }

        if (isDefiExchange) {
          storeExchangeSnapshot(nextExchange);
        }

        if (res?.status === "finished") {
          clearInterval(interval);
        }

      } catch (err) {
        console.error(err);
        setStatusError(
          err instanceof Error
            ? err.message
            : "Could not refresh the exchange status."
        );
      } finally {
        setLoading(false);
      }
    };

    const interval = setInterval(fetchExchange, 10000);
    fetchExchange();

    return () => {
      clearInterval(interval);
    };

  }, [defiProvider, id, isDefiExchange]);

  useEffect(() => {
    if (
      !id ||
      !exchange ||
      !isDefiExchange ||
      (!isAutoContractExchange(exchange) &&
        defiProvider !== "omnibridge" &&
        defiProvider !== "bridgers" &&
        defiProvider !== "changellydefi" &&
        defiProvider !== "sideshift" &&
        defiProvider !== "xswap")
    ) {
      return;
    }

    const sentHash = exchange.approvalHash || "";

    if (String(exchange.approvalType || "").toLowerCase() === "token-approval") return;
    if (approvalAccepted(exchange)) return;
    if (!sentHash || exchange.hashIn) return;

    const syncKey = `${exchange.intentId || exchange.id || id}:${sentHash}`;
    if (approvalSyncRef.current === syncKey) return;

    approvalSyncRef.current = syncKey;

    const sourceAddress = sourceWalletAddressForExchange(exchange);

    addDefiApproval({
      provider: defiProvider,
      routeProvider: defiProvider,
      routedProvider: defiProvider,
      routeAdapter: routeAdapterForExchange(exchange),
      id: exchange.intentId || exchange.id || id,
      intentId: exchange.intentId || exchange.id || id,
      approvalType: exchange.approvalType || "deposit",
      signedData: sentHash,
      sourceAddress,
      userAddress: sourceAddress,
      fromAddress: sourceAddress,
      txHash: sentHash,
    })
      .then(() => {
        const current = latestExchangeRef.current || exchange;
        const nextExchange = {
          ...current,
          hashIn: sentHash,
          approvalHash: sentHash,
          approvalAccepted: true,
          accepted: true,
          status: statusRank(current.status) < statusRank("confirming") ? "confirming" : current.status,
        };

        latestExchangeRef.current = nextExchange;
        setExchange(nextExchange);
        storeExchangeSnapshot(nextExchange);
      })
      .catch((err) => {
        console.warn(`${providerDisplayName(defiProvider)} approval sync is pending:`, err);
      });
  }, [defiProvider, exchange, id, isDefiExchange]);

  useEffect(() => {
    if (
      !id ||
      !exchange ||
      !isDefiExchange ||
      defiProvider !== "sushi" ||
      !isSushiSwapTransaction(exchange) ||
      exchange.status === "finished"
    ) {
      return;
    }

    const txHash = exchange.approvalHash || exchange.hashIn || "";
    if (!txHash) return;

    const trackKey = `${exchange.intentId || exchange.id || id}:${txHash}`;
    if (sushiReceiptTrackRef.current === trackKey) return;

    const chainFamily =
      exchange.sourceWallet?.chainFamily ||
      inferChainFamily(exchange.tickerFrom || "", exchange.networkFrom || "");

    if (chainFamily !== "evm") return;

    const provider = walletProviderForExchange(exchange, chainFamily);
    if (!provider?.request && !configuredEvmRpcUrls(exchange).length) return;

    sushiReceiptTrackRef.current = trackKey;

    const setTrackedExchange = (status: string, statusMessage: string, extras: Partial<Exchange> = {}) => {
      if (!mountedRef.current || sushiReceiptTrackRef.current !== trackKey) return;

      const current = latestExchangeRef.current || exchange;
      const nextExchange = {
        ...current,
        ...extras,
        status,
        statusMessage,
        approvalHash: current.approvalHash || txHash,
        hashIn: current.hashIn || txHash,
      };

      latestExchangeRef.current = nextExchange;
      setExchange(nextExchange);
      storeExchangeSnapshot(nextExchange);
    };

    const syncSushiStatus = (status: string, statusMessage: string, extras: Partial<Exchange> = {}) => {
      void addDefiApproval({
        provider: "sushi",
        id: exchange.intentId || exchange.id || id,
        intentId: exchange.intentId || exchange.id || id,
        approvalType: exchange.approvalType || "transaction",
        signedData: txHash,
        txHash,
        hashIn: txHash,
        approvalHash: txHash,
        hashOut: extras.hashOut,
        completedAt: extras.completedAt,
        status,
        statusMessage,
      }).catch((err) => {
        console.error("Could not sync Sushi status:", err);
      });
    };

    const trackReceipt = async () => {
      const startedAt = Date.now();
      setTrackedExchange("confirming", "Waiting for the Sushi swap transaction to confirm on-chain.");

      const receiptStatus = await waitForEvmReceiptStatus(provider, txHash, exchange);

      if (!mountedRef.current || sushiReceiptTrackRef.current !== trackKey) return;

      if (receiptStatus !== "confirmed") {
        if (receiptStatus === "failed") {
          const failedMessage = "The Sushi swap transaction failed on-chain.";
          setTrackedExchange("failed", failedMessage);
          syncSushiStatus("failed", failedMessage);
          return;
        }

        setTrackedExchange("confirming", "The Sushi swap transaction is still waiting for network confirmation.");
        sushiReceiptTrackRef.current = "";
        return;
      }

      await sleep(Math.max(0, 3500 - (Date.now() - startedAt)));
      const exchangingMessage = "Sushi confirmed the transaction. Finalizing the swap.";
      setTrackedExchange("exchanging", exchangingMessage);
      syncSushiStatus("exchanging", exchangingMessage);
      await sleep(3500);
      const completedAt = new Date().toISOString();
      const finishedMessage = "Sushi swap completed.";
      const finishedExtras = {
        hashOut: txHash,
        completedAt,
      };
      setTrackedExchange("finished", finishedMessage, finishedExtras);
      syncSushiStatus("finished", finishedMessage, finishedExtras);
    };

    void trackReceipt();
  }, [defiProvider, exchange, id, isDefiExchange]);

  /* ========================================= */
  /* DERIVED VALUES */
  /* ========================================= */

  const sendAmount =
    formatDisplayAmount(exchange?.amountFrom || "0", exchange?.tickerFrom || "", exchange?.networkFrom || "", isDefiExchange);

  const receiveAmount =
    formatDisplayAmount(exchange?.amountTo || "0", exchange?.tickerTo || "", exchange?.networkTo || "", isDefiExchange);

  const sendTicker =
    exchange?.tickerFrom || "";

  const sendNetwork = 
    exchange?.networkFrom || "";

  const receiveTicker =
    exchange?.tickerTo || "";
  
  const receiveNetwork =
    exchange?.networkTo || "";

  const depositAddress =
    exchange?.addressFrom || "";

  const exchangeStatus =
    exchange?.status || "created";
  const approvalType =
    exchange?.approvalType || "";
  const approvalPayload =
    approvalPayloadForExchange(exchange);
  const approvalLabel =
    approvalDisplayLabel(exchange, approvalPayload);
  const isDepositApproval =
    approvalType === "deposit" || isNativeTransferPayload(approvalPayload);
  const approvalHash =
    exchange?.approvalHash || "";
  const sendStepTitle =
    isDefiExchange
      ? isDepositApproval
        ? `Send ${sendTicker?.toUpperCase()}`
        : approvalLabel
        ? `Approve ${approvalLabel}`
        : "Approve swap"
      : `Send ${sendTicker?.toUpperCase()}`;
  const sendStepText =
    isDefiExchange
      ? isDepositApproval
        ? `Confirm the ${sendTicker?.toUpperCase()} transfer in your wallet to start this swap.`
        : "Review the connected-wallet request and sign the approval to continue this DeFi or cross-chain swap."
      : `Send the exact amount of ${sendTicker?.toUpperCase()} to the address below.`;

  const isFinished =
    exchangeStatus === "finished";
  const isFailed =
    ["failed", "expired", "refunded"].includes(String(exchangeStatus || "").toLowerCase());
  const estimatedTimeText =
    exchangeEstimatedTime(exchange, isDefiExchange, defiProvider);
  const paymentWindowText =
    exchangePaymentWindow(exchange, isDefiExchange, defiProvider);

  const handleBack = () => {
    if (window.history.length > 1) {
      navigate(-1);
      return;
    }

    navigate("/");
  };

  const handleApproveInWallet = async () => {
    setApprovalError("");

    if (!exchange || !id) return;
    if (!approvalPayload) {
      setApprovalError("The provider has not returned a wallet approval payload yet.");
      return;
    }

    try {
      setApproving(true);

      const chainFamily =
        exchange.sourceWallet?.chainFamily ||
        inferChainFamily(sendTicker, sendNetwork);
      const provider = await resolveWalletProviderForExchange(exchange, chainFamily);

      if (!provider) {
        throw new Error(
          `Open or reconnect ${exchange.sourceWallet?.walletName || chainFamilyLabel(chainFamily)} wallet, then try again.`
        );
      }

      const address = sourceWalletAddressForExchange(exchange);
      const approvalIsTransaction = isTransactionApproval(approvalType, approvalPayload);
      const result =
        chainFamily === "evm"
          ? await approveWithEvmWallet(provider, approvalPayload, address, approvalIsTransaction, exchange)
          : chainFamily === "solana"
            ? await approveWithSolanaWallet(provider, approvalPayload, approvalIsTransaction, approvalType, address)
            : await approveWithGenericWallet(provider, approvalPayload);

      const signedData = result.signedData || result.hash || result.signature || result.raw;
      const approvalAddress = String(result.account || address || "");
      const submittedApprovalType =
        exchange.approvalType || (isDepositApproval ? "deposit" : approvalLabel || "transaction");
      const submittedType = String(submittedApprovalType || "").toLowerCase();
      const submittedHash = String(result.hash || result.signature || signedData || "");

      if (submittedType === "token-approval" && chainFamily === "evm" && approvalIsTransaction && result.hash) {
        const receiptStatus = await waitForEvmReceiptStatus(provider, String(result.hash), exchange);

        if (receiptStatus === "failed") {
          throw new Error(`${providerDisplayName(defiProvider)} token allowance transaction failed on-chain.`);
        }

        if (receiptStatus !== "confirmed") {
          throw new Error("The token allowance transaction is still waiting for network confirmation. Wait for it to confirm, then approve the swap again.");
        }
      }

      let providerApprovalExchange: Exchange | null = null;
      let providerApprovalAccepted = false;

      if (
        (isAutoContractExchange(exchange) ||
          defiProvider === "omnibridge" ||
          defiProvider === "bridgers" ||
          defiProvider === "sushi" ||
          defiProvider === "changellydefi" ||
          defiProvider === "sideshift" ||
          defiProvider === "xswap") &&
        submittedApprovalType &&
        signedData
      ) {
        try {
          const approvalResponse = await addDefiApproval({
            provider: defiProvider,
            routeProvider: defiProvider,
            routedProvider: defiProvider,
            routeAdapter: routeAdapterForExchange(exchange),
            id: exchange.intentId || exchange.id || id,
            intentId: exchange.intentId || exchange.id || id,
            approvalType: submittedApprovalType,
            signedData,
            sourceAddress: approvalAddress,
            userAddress: approvalAddress,
            fromAddress: approvalAddress,
            txHash: result.hash || result.signature || signedData,
          });
          providerApprovalAccepted = true;

          if (
            approvalResponse &&
            typeof approvalResponse === "object" &&
            ("status" in approvalResponse || "approvalType" in approvalResponse || "paramsToSign" in approvalResponse)
          ) {
            providerApprovalExchange = approvalResponse as Exchange;
          }
        } catch (err) {
          if (!submittedHash) throw err;
          console.warn(`${providerDisplayName(defiProvider)} approval sync is pending:`, err);
        }
      }

      const submittedExchange = {
        ...exchange,
        approvalHash: submittedHash,
        approvalAccepted:
          providerApprovalAccepted ||
          approvalAccepted(providerApprovalExchange) ||
          exchange.approvalAccepted,
        accepted:
          providerApprovalAccepted ||
          approvalAccepted(providerApprovalExchange) ||
          exchange.accepted,
        status: exchange.status === "waiting" ? "confirming" : exchange.status,
      };
      const nextExchange = providerApprovalExchange
        ? mergeExchangeSnapshots(providerApprovalExchange, submittedExchange)
        : submittedExchange;

      latestExchangeRef.current = nextExchange;
      setExchange(nextExchange);
      storeExchangeSnapshot(nextExchange);
    } catch (err) {
      setApprovalError(err instanceof Error ? err.message : "The wallet approval was not completed.");
    } finally {
      setApproving(false);
    }
  };

  const currentStep = useMemo(() => {

    switch (exchangeStatus) {

      case "waiting":
        return 2;

      case "confirming":
        return 3;

      case "sending":
      case "exchanging":
        return 4;

      case "finished":
        return 5;

      default:
        return 1;
    }

  }, [exchangeStatus]);

  /* ========================================= */

  return (
    <div className="min-h-screen bg-[#F7F9FC]">

      <Navbar />

      <section className="mx-auto max-w-[1600px] px-6 pb-14 pt-6 lg:px-8">

        <div className="grid gap-6 lg:grid-cols-[1.15fr_0.7fr]">

          {/* ====================================================== */}
          {/* LEFT */}
          {/* ====================================================== */}

          <div className="rounded-[16px] border border-[#E5ECF7] bg-white p-7 shadow-[0_8px_30px_rgba(15,23,42,0.04)] transition-all duration-300">

            {/* BACK */}
            <button
              type="button"
              onClick={handleBack}
              className="mb-4 flex items-center gap-2 text-[16px] font-medium text-[#0F172A] transition-all duration-300 hover:text-[#2563EB]"
            >
              <ArrowLeft className="h-4 w-4" aria-hidden="true" />
              Back
            </button>

            {/* ====================================================== */}
            {/* HEADER */}
            {/* ====================================================== */}

            <div className="text-center">

              {isFinished ? (
                <>
                  <h1 className="text-[24px] font-semibold text-[#0F172A]">
                    Exchange completed
                  </h1>

                  <p className="mt-1 text-[18px] text-[#64748B]">
                    Your funds were exchanged successfully.
                  </p>
                </>
              ) : isFailed ? (
                <>
                  <h1 className="text-[24px] font-semibold text-[#0F172A]">
                    Exchange failed
                  </h1>

                  <p className="mt-1 text-[18px] text-[#64748B]">
                    The provider could not complete this exchange.
                  </p>
                </>
              ) : (
                <>
                  <h1 className="text-[24px] font-semibold text-[#0F172A]">
                    Exchange in progress
                  </h1>

                  <p className="mt-1 text-[18px] text-[#64748B]">
                    Please complete the steps to finish your exchange.
                  </p>
                </>
              )}

            </div>

            {statusError && (
              <div className="mx-auto mt-5 flex max-w-[700px] items-start gap-2 rounded-2xl border border-orange-200 bg-orange-50 px-4 py-3 text-[14px] font-medium text-orange-700">
                <AlertCircle size={17} className="mt-[2px] shrink-0" />
                <span>{statusError}</span>
              </div>
            )}

            {loading && !exchange && (
              <div className="mx-auto mt-5 max-w-[700px] rounded-2xl border border-[#E5ECF7] bg-[#FCFDFF] px-4 py-3 text-center text-[14px] font-medium text-[#64748B]">
                Loading exchange status...
              </div>
            )}

            {/* ====================================================== */}
            {/* TOP SUMMARY */}
            {/* ====================================================== */}

            {!isFinished && (
              <div className="mx-auto mt-4 flex max-w-[700px] items-center justify-between rounded-[18px] border border-[#E5ECF7] bg-[#FCFDFF] px-6 py-4 transition-all duration-300">

                {/* SEND */}
                <div>

                  <p className="text-[18px] text-[#64748B]">
                    You send
                  </p>

                  <div className="mt-2 flex items-center gap-3">

                    <CoinIcon ticker={sendTicker} network={sendNetwork} size="sm" />

                    <span className="text-[24px] font-semibold text-[#0F172A]">
                      {sendAmount} {sendTicker?.toUpperCase()}
                    </span>

                  </div>
                </div>

                {/* ARROW */}
                <div className="text-[24px] text-[#94A3B8]">
                  →
                </div>

                {/* RECEIVE */}
                <div>

                  <p className="text-[18px] text-[#64748B]">
                    You get
                  </p>

                  <div className="mt-2 flex items-center gap-3">

                    <CoinIcon ticker={receiveTicker} network={receiveNetwork} size="sm" />

                    <span className="text-[24px] font-bold text-[#0F172A]">
                      ≈ {receiveAmount} {receiveTicker?.toUpperCase()}
                    </span>

                  </div>
                </div>
              </div>
            )}

            {/* ====================================================== */}
            {/* SUCCESS */}
            {/* ====================================================== */}

            {isFinished ? (

              <div className="flex flex-col items-center py-16 transition-all duration-300">

                {/* SUCCESS ICON */}
                <div className="flex h-24 w-24 items-center justify-center rounded-full bg-[#DCFCE7]">

                  <div className="flex h-16 w-16 items-center justify-center rounded-full bg-[#16A34A] text-[30px] text-white">
                    ✓
                  </div>

                </div>

                {/* TITLE */}
                <h2 className="mt-8 text-[38px] font-bold tracking-[-1px] text-[#0F172A]">
                  Finished successfully
                </h2>

                {/* DESCRIPTION */}
                <p className="mt-3 max-w-[520px] text-center text-[18px] leading-8 text-[#64748B]">
                  Your exchange has been completed and{" "}
                  {receiveTicker?.toUpperCase()} has been sent
                  to your wallet successfully.
                </p>

                {/* SUMMARY */}
                <div className="mt-8 w-full max-w-[520px] rounded-[18px] border border-[#E5ECF7] bg-[#FCFDFF] p-6">

                  <div className="flex items-center justify-between">

                    <div>

                      <p className="text-[15px] text-[#64748B]">
                        Sent
                      </p>

                      <p className="mt-1 text-[22px] font-semibold text-[#0F172A]">
                        {sendAmount} {sendTicker?.toUpperCase()}
                      </p>

                    </div>

                    <div className="text-[22px] text-[#94A3B8]">
                      →
                    </div>

                    <div className="text-right">

                      <p className="text-[15px] text-[#64748B]">
                        Received
                      </p>

                      <p className="mt-1 text-[22px] font-semibold text-[#0F172A]">
                        {receiveAmount} {receiveTicker?.toUpperCase()}
                      </p>

                    </div>

                  </div>
                </div>

                {/* BUTTON */}
                <button
                  onClick={() => window.location.href = "/"}
                  className="mt-8 rounded-[14px] bg-[#2563EB] px-8 py-4 text-[17px] font-semibold text-white transition-all duration-300 hover:bg-[#1D4ED8]"
                >
                  Create a new exchange
                </button>

              </div>

            ) : (

              /* ====================================================== */
              /* TIMELINE */
              /* ====================================================== */

              <div className="relative mt-14 transition-all duration-300">

                {/* GLOBAL LINE */}
                <div className="absolute left-[15px] top-[10px] bottom-[20px] w-[2px] bg-[#E9EEF5]" />

                {/* STEP 1 */}
                <div className="relative flex gap-6 pb-5">

                  <StepNode
                    completed={currentStep > 1}
                    active={currentStep === 1}
                    number="1"
                  />

                  <div className="flex-1 pt-[2px]">

                    <div className="flex items-start justify-between">

                      <h3 className="text-[20px] font-semibold tracking-[-0.3px] text-[#0F172A]">
                        Exchange created
                      </h3>

                      <p className="mt-1 text-[15px] text-[#64748B]">
                        {exchange?.createdAt || "Just now"}
                      </p>

                    </div>

                    <div className="mt-2 inline-flex rounded-full bg-[#DCFCE7] px-4 py-1.5 text-[14px] font-semibold text-[#16A34A]">
                      Completed
                    </div>

                  </div>
                </div>

                {/* STEP 2 */}
                <div className="relative flex gap-6 pb-5">

                  <StepNode
                    completed={currentStep > 2}
                    active={currentStep === 2}
                    number="2"
                  />

                  <div className="flex-1">

                    <div className="rounded-[18px] border border-[#E5ECF7] bg-white p-6 shadow-[0_2px_10px_rgba(15,23,42,0.03)] transition-all duration-300">

                      {/* TOP */}
                      <div className="flex items-start justify-between">

                        <div>

                          <h3 className="text-[20px] font-semibold tracking-[-0.3px] text-[#0F172A]">
                            {sendStepTitle}
                          </h3>

                          <p className="mt-1 text-[15px] leading-7 text-[#64748B]">
                            {sendStepText}
                          </p>

                        </div>

                        {paymentWindowText && (
                          <div className="rounded-full bg-[#EEF4FF] px-3 py-1 text-[14px] font-semibold text-[#2563EB]">
                            {paymentWindowText}
                          </div>
                        )}

                      </div>

                      {/* ADDRESS */}
                      <div className="mt-5 rounded-[14px] border border-[#E8EEF7] bg-[#FCFDFF] p-5">

                        <p className="text-[14px] font-medium text-[#64748B]">
                          {isDefiExchange ? "approval details" : `${sendTicker?.toUpperCase()} deposit address`}
                        </p>

                        <div className="mt-4 flex items-center justify-between gap-4">

                          <div className="flex items-center gap-3 overflow-hidden">

                            <CoinIcon ticker={sendTicker} network={sendNetwork} size="md" />

                            <span className="truncate text-[16px] font-medium text-[#0F172A]">
                              {isDefiExchange
                                ? approvalHash
                                  ? `Submitted ${shortHash(approvalHash)}`
                                  : isDepositApproval
                                    ? depositAddress || transferPayloadDestination(approvalPayload) || "Waiting for deposit address"
                                    : approvalLabel || "Waiting for approval payload"
                                : depositAddress}
                            </span>

                          </div>

                          {isDefiExchange && (
                            <button
                              type="button"
                              onClick={() => void handleApproveInWallet()}
                              disabled={isFailed || !approvalPayload || approving || Boolean(approvalHash)}
                              className="inline-flex h-11 shrink-0 items-center justify-center gap-2 rounded-xl bg-[#2563EB] px-4 text-[14px] font-semibold text-white transition hover:bg-[#1D4ED8] disabled:cursor-not-allowed disabled:bg-[#CBD5E1]"
                            >
                              {approving ? (
                                <Loader2 size={16} className="animate-spin" />
                              ) : (
                                <Wallet size={16} />
                              )}
                              {approvalHash ? "Submitted" : approving ? "Opening..." : isDepositApproval ? "Send" : "Approve"}
                            </button>
                          )}

                          {!isDefiExchange && depositAddress && (
                          <div className="flex items-center gap-2">

                            <button className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5ECF7] bg-white transition-all duration-300 hover:bg-[#F8FAFC]">
                              ⧉
                            </button>

                            <button className="flex h-11 w-11 items-center justify-center rounded-xl border border-[#E5ECF7] bg-white transition-all duration-300 hover:bg-[#F8FAFC]">
                              ⌁
                            </button>

                          </div>
                          )}
                        </div>

                        {isDefiExchange && approvalError && (
                          <div className="mt-4 flex items-start gap-2 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-[13px] font-medium text-red-600">
                            <AlertCircle size={15} className="mt-[1px] shrink-0" />
                            <span>{approvalError}</span>
                          </div>
                        )}

                        {isDefiExchange && !approvalPayload && !approvalError && (
                          <p className="mt-4 text-[13px] font-medium text-[#64748B]">
                            Waiting for the provider to return the wallet request.
                          </p>
                        )}
                      </div>
                    </div>
                  </div>
                </div>

                {/* STEP 3 */}
                <div className="relative flex gap-6 pb-5">

                  <StepNode
                    completed={currentStep > 3}
                    active={currentStep === 3}
                    number="3"
                  />

                  <div className="pt-[2px]">

                    <h3 className="text-[20px] font-semibold tracking-[-0.3px] text-[#0F172A]">
                      Confirmations
                    </h3>

                    <p className="mt-1 text-[15px] text-[#64748B]">
                      Wait for the required number of confirmations.
                    </p>

                  </div>
                </div>

                {/* STEP 4 */}
                <div className="relative flex gap-6 pb-5">

                  <StepNode
                    completed={currentStep > 4}
                    active={currentStep === 4}
                    number="4"
                  />

                  <div className="pt-[2px]">

                    <h3 className="text-[20px] font-semibold tracking-[-0.3px] text-[#0F172A]">
                      Exchanging
                    </h3>

                    <p className="mt-1 text-[15px] text-[#64748B]">
                      We will exchange {sendTicker?.toUpperCase()} to{" "}
                      {receiveTicker?.toUpperCase()}.
                    </p>

                  </div>
                </div>

                {/* STEP 5 */}
                <div className="relative flex gap-6">

                  <StepNode
                    completed={currentStep === 5}
                    active={currentStep === 5}
                    number="5"
                  />

                  <div className="pt-[2px]">

                    <h3 className="text-[20px] font-semibold tracking-[-0.3px] text-[#0F172A]">
                      Complete
                    </h3>

                    <p className="mt-1 text-[15px] text-[#64748B]">
                      {receiveTicker?.toUpperCase()} will be sent to your wallet.
                    </p>

                  </div>
                </div>

              </div>
            )}
          </div>

          {/* ====================================================== */}
          {/* RIGHT */}
          {/* ====================================================== */}

          <div className="space-y-2">

            {/* EXCHANGE INFO */}
            <div className="rounded-[16px] border border-[#E5ECF7] bg-white p-6 shadow-[0_8px_30px_rgba(15,23,42,0.04)]">

              <h3 className="text-[24px] font-semibold text-[#0F172A]">
                Exchange info
              </h3>

              <div className="mt-3 space-y-3">

                <InfoRow
                  label="Exchange ID"
                  value={id || ""}
                />

                <InfoRow
                  label="Status"
                  value={exchangeStatus}
                />

                <InfoRow
                  label="Partner"
                  value={
                    isDefiExchange
                      ? providerDisplayName(defiProvider)
                      : String(exchange?.provider || "").toLowerCase() === "kucoin"
                        ? "KuCoin"
                        : "Changelly"
                  }
                />

                <InfoRow
                  label="You send"
                  value={`${sendAmount} ${sendTicker?.toUpperCase()}`}
                />

                <InfoRow
                  label="You get"
                  value={`≈ ${receiveAmount} ${receiveTicker?.toUpperCase()}`}
                />

                {!isFinished && !isFailed && (
                  <InfoRow
                    label="Estimated time"
                    value={estimatedTimeText}
                  />
                )}

                {!isFinished && !isFailed && paymentWindowText && (
                  <InfoRow
                    label="Payment window"
                    value={paymentWindowText}
                  />
                )}

                {isFinished && (
                  <InfoRow
                    label="Completed"
                    value={exchange?.completedAt || "Just now"}
                  />
                )}

              </div>
            </div>

            {/* SECURITY */}
            <div className="rounded-[20px] border border-[#DCE7F5] bg-[#F8FBFF] px-7 py-8">

              <div className="flex items-start gap-4">

                <div className="flex h-14 w-14 items-center justify-center rounded-2xl bg-white text-[#2563EB] shadow-sm">
                  <ShieldCheck size={28} />
                </div>

                <div>

                  <h3 className="text-[20px] font-bold text-[#0F172A]">
                    Your exchange is secure
                  </h3>

                  <p className="mt-1 text-[16px] leading-7 text-[#64748B]">
                    We use industry-standard security and never store your funds.
                  </p>

                </div>
              </div>
            </div>
          </div>

        </div>
      </section>

      <Footer />
    </div>
  );
}

const exchangeSnapshotKey = (id: string) => `wegoexchange:exchange:${id}`;

function isUuid(value: string) {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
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

function normalizeDefiProviderFromExchangeId(id?: string): DefiProvider | "" {
  const value = String(id || "").trim().toLowerCase();
  if (/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value)) {
    return "changellydefi";
  }
  if (value.startsWith("changelly-") || value.startsWith("changellydefi-")) return "changellydefi";
  if (value.startsWith("sushi-") || value.startsWith("sushiswap-")) return "sushi";
  if (value.startsWith("sideshift-") || value.startsWith("side-shift-")) return "sideshift";
  if (value.startsWith("gmx-")) return "gmx";
  if (value.startsWith("xswap-v2-") || value.startsWith("xswapv2-") || value.startsWith("xswap-")) return "xswap";
  if (value.startsWith("bridgers-") || value.startsWith("bridger-")) return "bridgers";
  if (value.startsWith("omnibridge-") || value.startsWith("omni-")) return "omnibridge";
  return "";
}

function providerDisplayName(provider: DefiProvider) {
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

function routeAdapterForExchange(exchange: Exchange | null) {
  return String(
    firstPresent(
      exchange?.routeAdapter,
      rawField(exchange?.raw, ["routeAdapter", "adapter", "quote.routeAdapter", "quote.raw.routeAdapter"])
    ) || ""
  ).trim();
}

function isAutoContractExchange(exchange: Exchange | null) {
  return normalizeDefiProvider(exchange?.provider) === "auto" && Boolean(routeAdapterForExchange(exchange));
}

function sourceWalletAddressForExchange(exchange: Exchange | null) {
  return String(
    firstPresent(
      exchange?.sourceWallet?.address,
      rawField(exchange?.raw, ["sourceAddress", "source_address", "userAddress", "user_address", "fromAddress", "from_address"])
    ) || ""
  ).trim();
}

function approvalAccepted(exchange: Exchange | null) {
  return Boolean(
    exchange?.approvalAccepted ||
      exchange?.accepted ||
      rawField(exchange?.raw, ["approvalAccepted", "approval_accepted", "accepted"])
  );
}

function exchangeStatusMessage(exchange: Exchange | null) {
  const message = String(exchange?.statusMessage || "").trim();
  const status = String(exchange?.status || "").toLowerCase();

  if (!message) return "";
  if (exchange?.stale || ["failed", "expired", "refunded"].includes(status)) return message;

  return "";
}

function exchangeEstimatedTime(exchange: Exchange | null, isDefi: boolean, provider: DefiProvider) {
  const explicitText = String(
    firstPresent(
      exchange?.estimatedTime,
      rawField(exchange?.raw, ["estimatedTime", "estimated_time", "timeEstimate", "time_estimate"])
    ) || ""
  ).trim();

  if (explicitText) return explicitText;

  const seconds = numericSeconds(
    firstPresent(
      exchange?.averageShiftSeconds,
      exchange?.estimatedSeconds,
      rawField(exchange?.quote, ["averageShiftSeconds", "estimatedSeconds"]),
      rawField(exchange?.raw, [
        "averageShiftSeconds",
        "estimatedSeconds",
        "quote.averageShiftSeconds",
        "quote.estimatedSeconds",
        "quote.quote.averageShiftSeconds",
        "quote.quote.estimatedSeconds",
      ])
    )
  );

  if (seconds !== null) return formatEstimatedSeconds(seconds);
  if (!isDefi) return "Usually 5-30 minutes after deposit confirmation";
  if (provider === "sideshift") return "Usually under 1 minute after deposit confirmation";
  if (provider === "sushi" || provider === "xswap") return "Usually 1-2 minutes after wallet confirmation";
  if (provider === "changellydefi" || provider === "bridgers" || provider === "omnibridge") {
    return "Varies by route and network confirmation time";
  }
  if (isAutoContractExchange(exchange)) return "Usually 1-2 minutes after wallet confirmation";

  return "Varies by provider and network confirmation time";
}

function numericSeconds(value: unknown) {
  if (value === null || value === undefined || value === "") return null;

  const number = Number(value);
  return Number.isFinite(number) && number > 0 ? number : null;
}

function formatEstimatedSeconds(seconds: number) {
  if (seconds < 60) return `Usually about ${Math.max(1, Math.round(seconds))} seconds`;
  if (seconds < 90) return "Usually about 1 minute";

  const minutes = Math.max(1, Math.round(seconds / 60));
  return `Usually about ${minutes} minutes`;
}

function exchangePaymentWindow(exchange: Exchange | null, isDefi: boolean, provider: DefiProvider) {
  const validUntil = firstPresent(
    exchange?.validUntil,
    exchange?.deadlineAt,
    rawField(exchange?.quote, ["expiresAt", "expires_at", "validUntil", "valid_until"]),
    rawField(exchange?.raw, [
      "expiresAt",
      "expires_at",
      "validUntil",
      "valid_until",
      "quote.expiresAt",
      "quote.expires_at",
      "quote.validUntil",
      "quote.valid_until",
    ])
  );
  const relative = formatExpiryWindow(validUntil);

  if (relative) return relative;
  if (isDefi && provider === "sideshift") return "15 minutes if unpaid";

  return "";
}

function formatExpiryWindow(value: unknown) {
  const timestamp = timestampMs(value);
  if (timestamp === null) return "";

  const diffMs = timestamp - Date.now();
  if (diffMs <= 0) return "Expired if unpaid";

  const minutes = Math.ceil(diffMs / 60000);
  if (minutes <= 1) return "Expires in under 1 minute if unpaid";
  if (minutes < 60) return `Expires in ${minutes} minutes if unpaid`;

  const hours = Math.ceil(minutes / 60);
  return `Expires in ${hours} hours if unpaid`;
}

function timestampMs(value: unknown) {
  if (value === null || value === undefined || value === "") return null;

  if (typeof value === "number" && Number.isFinite(value)) {
    return value > 100000000000 ? value : value * 1000;
  }

  const text = String(value).trim();
  if (!text) return null;
  if (/^\d+$/.test(text)) {
    const number = Number(text);
    return Number.isFinite(number) ? (number > 100000000000 ? number : number * 1000) : null;
  }

  const parsed = Date.parse(text);
  return Number.isFinite(parsed) ? parsed : null;
}

function hasValue(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";
  if (typeof value === "number") return Number.isFinite(value) && value !== 0;
  if (Array.isArray(value)) return value.length > 0;
  if (typeof value === "object") return Object.keys(value).length > 0;
  return true;
}

function hasExchangeFieldValue(key: string, value: unknown) {
  if (["amountFrom", "amountTo"].includes(key) && String(value || "").trim() === "0") {
    return false;
  }

  return hasValue(value);
}

function mergeExchangeSnapshots(incoming: Exchange, previous: Exchange | null): Exchange {
  if (!previous) return incoming;

  const merged = { ...previous, ...incoming };
  const keys = new Set([...Object.keys(previous), ...Object.keys(incoming)]);
  const stageChangedFromTokenApprovalToSwap =
    rawStage(previous) === "token-approval" &&
    rawStage(incoming) === "swap-transaction";

  keys.forEach((key) => {
    if (stageChangedFromTokenApprovalToSwap && (key === "approvalHash" || key === "hashIn" || key === "status")) {
      return;
    }

    const previousValue = previous[key as keyof Exchange];
    const incomingValue = incoming[key as keyof Exchange];

    if (!hasExchangeFieldValue(key, incomingValue) && hasExchangeFieldValue(key, previousValue)) {
      (merged as Record<string, unknown>)[key] = previousValue;
    }
  });

  if (
    !stageChangedFromTokenApprovalToSwap &&
    (previous.approvalHash || isSushiSwapTransaction(previous)) &&
    statusRank(previous.status) > statusRank(incoming.status) &&
    statusRank(incoming.status) < statusRank("finished")
  ) {
    merged.status = previous.status;
  }

  if (stageChangedFromTokenApprovalToSwap) {
    merged.approvalHash = incoming.approvalHash || "";
    merged.hashIn = incoming.hashIn || "";
    merged.status = incoming.status || "waiting";
  }

  return merged;
}

function rawStage(exchange: Exchange | null) {
  return String(rawField(exchange?.raw, ["stage"]) || "").toLowerCase();
}

function isSushiSwapTransaction(exchange: Exchange | null) {
  if (normalizeDefiProvider(exchange?.provider) !== "sushi") return false;
  if (rawStage(exchange) === "swap-transaction") return true;

  const approvalType = String(exchange?.approvalType || "").toLowerCase();
  return (
    (approvalType === "transaction" || approvalType === "tx") &&
    !rawStage(exchange).includes("token-approval")
  );
}

function approvalDisplayLabel(exchange: Exchange | null, approvalPayload: unknown) {
  const type = String(exchange?.approvalType || "").toLowerCase();

  if (type === "token-approval") return `${String(exchange?.tickerFrom || "token").toUpperCase()} allowance`;
  if (type === "transaction") return "swap transaction";
  if (exchange?.approvalType) return exchange.approvalType;
  if (approvalPayload) return "transaction";

  return "";
}

function statusRank(status?: string) {
  const value = String(status || "").toLowerCase();

  if (["finished", "complete", "completed"].includes(value)) return 5;
  if (["sending", "exchanging"].includes(value)) return 4;
  if (["confirming", "confirmation"].includes(value)) return 3;
  if (["waiting", "created", "new"].includes(value)) return 2;
  if (["failed", "refunded"].includes(value)) return 6;

  return 1;
}

function loadStoredExchangeSnapshot(id?: string): Exchange | null {
  if (!id || typeof window === "undefined") return null;

  try {
    const raw = window.localStorage.getItem(exchangeSnapshotKey(id));
    return raw ? (JSON.parse(raw) as Exchange) : null;
  } catch {
    return null;
  }
}

function storeExchangeSnapshot(exchange: Exchange | null) {
  const id = exchange?.intentId || exchange?.id;
  if (!id || typeof window === "undefined") return;

  try {
    window.localStorage.setItem(exchangeSnapshotKey(id), JSON.stringify(exchange));
  } catch {
    // Local storage is a convenience cache; status polling remains the source of truth.
  }
}

type WalletChainFamily = NonNullable<NonNullable<Exchange["sourceWallet"]>["chainFamily"]>;

type BrowserWalletProvider = {
  request?: (args: unknown, params?: unknown) => Promise<unknown>;
  connect?: (args?: unknown) => Promise<unknown>;
  signMessage?: (message: Uint8Array | string, encoding?: string) => Promise<unknown>;
  signTransaction?: (transaction: SolanaTransactionPayload) => Promise<unknown>;
  signAndSendTransaction?: (transaction: unknown) => Promise<unknown>;
  publicKey?: { toString: () => string } | string;
  selectedAddress?: string;
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isPhantom?: boolean;
  isRabby?: boolean;
  providers?: BrowserWalletProvider[];
};

type WalletRuntimeWindow = Window & {
  ethereum?: BrowserWalletProvider;
  phantom?: { ethereum?: BrowserWalletProvider; solana?: BrowserWalletProvider };
  solana?: BrowserWalletProvider;
  solflare?: BrowserWalletProvider;
  braveSolana?: BrowserWalletProvider;
  coinbaseSolana?: BrowserWalletProvider;
  rabby?: BrowserWalletProvider;
};

type WalletApprovalResult = {
  account?: string;
  hash?: string;
  signature?: string;
  signedData?: unknown;
  raw?: unknown;
};
type SolanaTransactionPayload = Transaction | VersionedTransaction;
type BridgersSolanaInstruction = {
  keys?: Array<{
    pubkey?: string;
    isSigner?: boolean;
    isWritable?: boolean;
  }>;
  programId?: string;
  data?: number[] | string;
};
type BridgersSolanaInstructionBundle = {
  tx: BridgersSolanaInstruction[];
  signer?: unknown;
};

const ERC20_BALANCE_OF_SELECTOR = "0x70a08231";
const ERC20_ALLOWANCE_SELECTOR = "0xdd62ed3e";
const ERC20_APPROVE_SELECTOR = "0x095ea7b3";
const ERC20_TRANSFER_SELECTOR = "0xa9059cbb";

function approvalPayloadForExchange(exchange: Exchange | null) {
  const directPayload = firstPresent(
    exchange?.paramsToSign,
    exchange?.txData,
    rawField(exchange?.raw, ["params_to_sign", "paramsToSign", "txData", "data"])
  );

  if (directPayload) return directPayload;

  const provider = normalizeDefiProvider(exchange?.provider);

  if (
    !exchange ||
    (provider !== "omnibridge" &&
      provider !== "bridgers" &&
      provider !== "changellydefi" &&
      provider !== "sideshift" &&
      provider !== "xswap")
  ) {
    return undefined;
  }

  const depositAddress = String(
    firstPresent(
      exchange?.addressFrom,
      rawField(exchange?.raw, [
        "platformAddr",
        "platformAddress",
        "payinAddr",
        "payinAddress",
        "depositAddr",
        "depositAddress",
        "depositAddressDisplay",
        "receiverAddress",
        "fromAddress",
        "depositInfo.address",
        "txData.platformAddr",
        "txData.platformAddress",
        "txData.payinAddr",
        "txData.payinAddress",
        "txData.depositAddr",
      ])
    ) || ""
  );

  if (!depositAddress) {
    return undefined;
  }

  if (!isNativeSendCurrency(exchange.tickerFrom || "", exchange.networkFrom || "")) {
    const tokenContract = evmTokenContractForExchange(exchange);
    const decimals = tokenDecimalsForExchange(exchange);

    if (!isEvmAddress(depositAddress)) return undefined;
    if (!tokenContract || !isEvmAddress(tokenContract)) return undefined;

    return {
      to: tokenContract,
      value: "0x0",
      data: `${ERC20_TRANSFER_SELECTOR}${evmAddressCallParam(depositAddress)}${uint256CallParam(
        decimalToBaseUnits(exchange.amountFrom || "0", decimals)
      )}`,
      chainId: evmNetworkForExchange(exchange)?.chainId,
    };
  }

  return {
    kind: "native-transfer",
    to: depositAddress,
    amount: exchange.amountFrom || "0",
    ticker: exchange.tickerFrom,
    network: exchange.networkFrom,
    decimals: decimalsForDisplay(exchange.tickerFrom || "", exchange.networkFrom || "") || 18,
  };
}

function evmTokenContractForExchange(exchange: Exchange | null) {
  const direct = String(
    firstPresent(
      exchange?.providerTickerFrom,
      rawField(exchange?.quote, [
        "from.contractAddress",
        "from.contract_address",
        "from.address",
        "depositToken.contractAddress",
        "depositToken.address",
      ]),
      rawField(exchange?.raw, [
        "from.contractAddress",
        "from.contract_address",
        "from.address",
        "depositToken.contractAddress",
        "depositToken.address",
        "quote.from.contractAddress",
        "quote.from.contract_address",
        "quote.from.address",
      ])
    ) || ""
  ).trim();

  if (isEvmAddress(direct)) return direct;

  const key = `${String(exchange?.tickerFrom || "").toLowerCase()}:${networkAlias(exchange?.networkFrom || "")}`;
  const knownContracts: Record<string, string> = {
    "uni:eth": "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
    "uni:ethereum": "0x1f9840a85d5aF5bf1D1762F925BDADdC4201F984",
    "usdc:eth": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "usdc:ethereum": "0xA0b86991c6218b36c1d19D4a2e9Eb0cE3606eB48",
    "usdt:eth": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    "usdt:ethereum": "0xdAC17F958D2ee523a2206206994597C13D831ec7",
    "dai:eth": "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    "dai:ethereum": "0x6B175474E89094C44Da98b954EedeAC495271d0F",
    "wbtc:eth": "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    "wbtc:ethereum": "0x2260FAC5E5542a773Aa44fBCfeDf7C193bc2C599",
    "usdc:polygon": "0x3c499c542cef5e3811e1192ce70d8cc03d5c3359",
    "usdt:polygon": "0xc2132D05D31c914a87C6611C10748AaCBaB04ee",
    "dai:polygon": "0x8f3Cf7ad23Cd3CaDbD9735AFf958023239c6A063",
    "usdc:bsc": "0x8AC76a51cc950d9822D68b83fE1Ad97B32Cd580d",
    "usdt:bsc": "0x55d398326f99059fF775485246999027B3197955",
    "dai:bsc": "0x1AF3F329e8BE154074D8769D1FFa4eE058B1DBc3",
  };

  return knownContracts[key] || "";
}

function tokenDecimalsForExchange(exchange: Exchange | null) {
  const rawDecimals = firstPresent(
    rawField(exchange?.quote, ["from.decimals", "depositToken.decimals"]),
    rawField(exchange?.raw, ["from.decimals", "depositToken.decimals", "quote.from.decimals"])
  );
  const number = Number(rawDecimals);

  if (Number.isFinite(number) && number >= 0) return Math.trunc(number);
  return decimalsForDisplay(exchange?.tickerFrom || "", exchange?.networkFrom || "") || 18;
}

function networkAlias(network: string) {
  const value = String(network || "").toLowerCase();
  if (value === "erc20") return "eth";
  if (value === "bep20" || value === "bnb") return "bsc";
  if (value === "matic" || value === "poly") return "polygon";
  return value;
}

function inferChainFamily(ticker: string, network: string): WalletChainFamily {
  const key = `${ticker || ""} ${network || ""}`.toLowerCase();

  if (key.includes("sol")) return "solana";
  if (key.includes("btc") || key.includes("bitcoin")) return "bitcoin";
  if (key.includes("trx") || key.includes("tron")) return "tron";

  return "evm";
}

function isNativeSendCurrency(ticker: string, network: string) {
  const tickerKey = ticker.toLowerCase();
  const networkKey = network.toLowerCase();
  const nativeTickers = new Set([
    "ada",
    "avax",
    "bch",
    "bnb",
    "btc",
    "dash",
    "doge",
    "dot",
    "etc",
    "eth",
    "flow",
    "hbar",
    "iost",
    "kaspa",
    "klay",
    "ltc",
    "matic",
    "pol",
    "sol",
    "sui",
    "theta",
    "ton",
    "trx",
    "vet",
    "xlm",
    "xrp",
    "xdc",
  ]);

  return nativeTickers.has(tickerKey) || (tickerKey !== "" && tickerKey === networkKey);
}

function chainFamilyLabel(chainFamily: WalletChainFamily) {
  if (chainFamily === "evm") return "EVM";
  if (chainFamily === "solana") return "Solana";
  if (chainFamily === "tron") return "Tron";

  return "Bitcoin";
}

function walletProviderForExchange(exchange: Exchange, chainFamily: WalletChainFamily) {
  if (typeof window === "undefined") return null;

  const win = window as WalletRuntimeWindow;
  const walletId = String(exchange.sourceWallet?.walletId || "").toLowerCase();

  if (chainFamily === "solana") {
    if (walletId === "phantom") return win.phantom?.solana || (win.solana?.isPhantom ? win.solana : undefined) || null;
    if (walletId === "solflare") return win.solflare || (win.solana && !win.solana.isPhantom ? win.solana : undefined) || null;
    if (walletId === "brave") return win.braveSolana || null;
    if (walletId === "coinbase") return win.coinbaseSolana || null;

    return win.phantom?.solana || win.solana || win.solflare || win.braveSolana || win.coinbaseSolana || null;
  }

  if (chainFamily === "evm") {
    return (
      (getEvmProviderForWallet(walletId, {
        allowGenericFallback: !walletId,
      }) as BrowserWalletProvider | undefined) || null
    );
  }

  return null;
}

async function resolveWalletProviderForExchange(exchange: Exchange, chainFamily: WalletChainFamily) {
  const provider = walletProviderForExchange(exchange, chainFamily);
  if (provider || chainFamily !== "evm") return provider;

  await waitForEip6963Providers();
  return walletProviderForExchange(exchange, chainFamily);
}

async function approveWithEvmWallet(
  provider: BrowserWalletProvider,
  payload: unknown,
  address: string,
  isTransaction: boolean,
  exchange: Exchange | null = null
): Promise<WalletApprovalResult> {
  const account = await ensureEvmWalletReady(provider, address, exchange);

  if (isTransaction || looksLikeEvmTransaction(payload)) {
    const tx = normalizeEvmTransaction(payload, account);
    await ensureEvmTransactionBalance(provider, account, tx, exchange);

    let hash: unknown;
    try {
      hash = await walletRequest(provider, "eth_sendTransaction", [tx]);
    } catch (err) {
      throw new Error(evmTransactionErrorMessage(err, exchange));
    }

    return {
      account,
      hash: String(hash || ""),
      raw: hash,
    };
  }

  const signPayload =
    normalizeChangellyPermit2Payload(payload, exchange) ||
    normalizeSignPayload(payload);

  if (typeof signPayload === "object" && signPayload && hasTypedDataShape(signPayload)) {
    await ensureChangellyPermit2TokenAllowance(provider, account, payload, exchange, signPayload);

    const signedData = await signTypedDataWithEvmWallet(provider, account, signPayload);

    return { account, signedData, raw: signedData };
  }

  const message = typeof signPayload === "string" ? signPayload : JSON.stringify(signPayload);
  const signedData = await walletRequest(provider, "personal_sign", [message, account]);

  return { account, signedData, raw: signedData };
}

async function ensureEvmWalletReady(
  provider: BrowserWalletProvider,
  expectedAddress: string,
  exchange: Exchange | null
) {
  const accounts = await walletRequest(provider, "eth_requestAccounts");
  const connectedAccount = extractAddress(accounts) || provider.selectedAddress || "";
  const normalizedExpectedAddress = String(expectedAddress || "").trim();

  if (!connectedAccount && !normalizedExpectedAddress) {
    throw new Error("Connect the source wallet before signing this approval.");
  }

  if (
    connectedAccount &&
    normalizedExpectedAddress &&
    connectedAccount.toLowerCase() !== normalizedExpectedAddress.toLowerCase()
  ) {
    throw new Error(
      `Switch your wallet to ${shortHash(normalizedExpectedAddress)} before signing this approval.`
    );
  }

  const expectedNetwork = evmNetworkForExchange(exchange);
  if (expectedNetwork) {
    const currentChainId = normalizeRpcChainId(
      await walletRequest(provider, "eth_chainId").catch(() => undefined)
    );

    if (currentChainId && currentChainId !== expectedNetwork.chainId) {
      try {
        await walletRequest(provider, "wallet_switchEthereumChain", [
          { chainId: expectedNetwork.chainId },
        ]);
      } catch (switchError) {
        const added = await addEvmNetwork(provider, expectedNetwork).catch(() => false);
        if (added) return normalizedExpectedAddress || connectedAccount;

        void switchError;
        throw new Error(`Switch your wallet to ${expectedNetwork.label} before signing this approval.`);
      }
    }
  }

  return normalizedExpectedAddress || connectedAccount;
}

async function ensureEvmTransactionBalance(
  provider: BrowserWalletProvider,
  account: string,
  tx: Record<string, unknown>,
  exchange: Exchange | null
) {
  const value = bigintFromTokenAmount(tx.value);
  let gasLimit = bigintFromTokenAmount(tx.gas || tx.gasLimit);
  let gasPrice = bigintFromTokenAmount(tx.maxFeePerGas || tx.gasPrice);

  if (gasLimit <= 0n) {
    const estimateTx: Record<string, unknown> = { ...tx, from: account };
    delete estimateTx.gas;
    delete estimateTx.gasLimit;
    const estimatedGas = await walletRequest(provider, "eth_estimateGas", [estimateTx]).catch(() => undefined);
    gasLimit = bigintFromTokenAmount(estimatedGas);
  }

  if (gasPrice <= 0n) {
    const currentGasPrice = await walletRequest(provider, "eth_gasPrice").catch(() => undefined);
    gasPrice = bigintFromTokenAmount(currentGasPrice);
  }

  const gasCost = gasLimit > 0n && gasPrice > 0n ? gasLimit * gasPrice : 0n;
  const required = value + gasCost;
  if (required <= 0n) return;

  const balanceRaw = await walletRequest(provider, "eth_getBalance", [account, "latest"]).catch(() => undefined);
  const balance = bigintFromTokenAmount(balanceRaw);

  if (balanceRaw !== undefined && balance < required) {
    const ticker = evmNativeTickerForExchange(exchange);
    throw new Error(
      `The source wallet has ${formatNativeTokenUnits(balance)} ${ticker}, but this transaction needs about ${formatNativeTokenUnits(required)} ${ticker} including network gas.`
    );
  }
}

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

function evmNetworkForExchange(exchange: Exchange | null) {
  const network = String(exchange?.networkFrom || "").toLowerCase();
  const ticker = String(exchange?.tickerFrom || "").toLowerCase();
  const key = network || ticker;
  const networks: Record<string, EvmNetworkConfig> = {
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

  return networks[key] || networks[ticker] || undefined;
}

async function addEvmNetwork(
  provider: BrowserWalletProvider,
  network: EvmNetworkConfig
) {
  await walletRequest(provider, "wallet_addEthereumChain", [
    {
      chainId: network.chainId,
      chainName: network.label,
      nativeCurrency: network.nativeCurrency,
      rpcUrls: network.rpcUrls,
      blockExplorerUrls: network.blockExplorerUrls,
    },
  ]);

  const currentChainId = normalizeRpcChainId(
    await walletRequest(provider, "eth_chainId").catch(() => undefined)
  );

  return currentChainId === network.chainId;
}

function normalizeRpcChainId(value: unknown) {
  const text = String(value || "").trim().toLowerCase();
  if (!text) return "";

  if (/^0x[0-9a-f]+$/i.test(text)) {
    return `0x${BigInt(text).toString(16)}`;
  }

  if (/^\d+$/.test(text)) {
    return `0x${BigInt(text).toString(16)}`;
  }

  return text;
}

function evmNativeTickerForExchange(exchange: Exchange | null) {
  const network = String(exchange?.networkFrom || exchange?.tickerFrom || "").toLowerCase();

  if (["bsc", "bnb"].includes(network)) return "BNB";
  if (["polygon", "matic", "pol"].includes(network)) return "POL";
  if (["avalanche", "avax", "avaxc"].includes(network)) return "AVAX";
  if (["xdc", "xinfin"].includes(network)) return "XDC";

  return "ETH";
}

function formatNativeTokenUnits(value: bigint) {
  const decimals = 18;
  const padded = value.toString().padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals) || "0";
  const fraction = padded.slice(-decimals).replace(/0+$/, "").slice(0, 8);

  return fraction ? `${whole}.${fraction}` : whole;
}

function evmTransactionErrorMessage(error: unknown, exchange: Exchange | null) {
  const message = walletErrorMessage(error);
  const lower = message.toLowerCase();

  if (lower.includes("user rejected") || lower.includes("user denied") || lower.includes("rejected the request")) {
    return "The wallet transaction was rejected.";
  }

  if (lower.includes("insufficient funds") || lower.includes("insufficient balance")) {
    return `The source wallet does not have enough ${evmNativeTickerForExchange(exchange)} for the swap amount and network gas.`;
  }

  if (!message || lower === "unexpected error" || lower.includes("internal error")) {
    return `The wallet could not send this transaction. Check ${evmNativeTickerForExchange(exchange)} balance for the swap amount plus gas, make sure the wallet is on the correct network, then try again.`;
  }

  return message;
}

async function ensureChangellyPermit2TokenAllowance(
  provider: BrowserWalletProvider,
  account: string,
  payload: unknown,
  exchange: Exchange | null,
  typedData: object
) {
  if (String(exchange?.provider || "").toLowerCase() !== "changelly") return;
  if (String(exchange?.approvalType || "").toLowerCase() !== "permit2") return;

  const tokenAddress = permit2TokenAddress(payload, exchange, typedData);
  const permit2Address = permit2ContractAddress(payload, typedData);
  const requiredAmount = permit2RequiredAmount(payload, exchange, typedData);

  if (!isEvmAddress(tokenAddress) || !isEvmAddress(permit2Address) || requiredAmount <= 0n) {
    return;
  }

  const tokenBalance = await readErc20Value(
    provider,
    tokenAddress,
    `${ERC20_BALANCE_OF_SELECTOR}${evmAddressCallParam(account)}`
  );

  if (tokenBalance < requiredAmount) {
    throw new Error(
      `The source wallet has ${formatTokenUnits(tokenBalance, exchange)} ${String(exchange?.tickerFrom || "token").toUpperCase()}, but this intent needs ${formatTokenUnits(requiredAmount, exchange)}.`
    );
  }

  const allowance = await readErc20Value(
    provider,
    tokenAddress,
    `${ERC20_ALLOWANCE_SELECTOR}${evmAddressCallParam(account)}${evmAddressCallParam(permit2Address)}`
  );

  if (allowance >= requiredAmount) return;

  const approvalHash = String(
    (await walletRequest(provider, "eth_sendTransaction", [
      {
        from: account,
        to: tokenAddress,
        data: `${ERC20_APPROVE_SELECTOR}${evmAddressCallParam(permit2Address)}${uint256CallParam(requiredAmount)}`,
      },
    ])) || ""
  );
  const confirmed = await waitForEvmReceipt(provider, approvalHash);

  if (!confirmed) {
    throw new Error("The Permit2 token allowance transaction was submitted but is not confirmed yet. Wait for it to confirm, then approve the swap again.");
  }

  const updatedAllowance = await readErc20Value(
    provider,
    tokenAddress,
    `${ERC20_ALLOWANCE_SELECTOR}${evmAddressCallParam(account)}${evmAddressCallParam(permit2Address)}`
  );

  if (updatedAllowance < requiredAmount) {
    throw new Error("The Permit2 token allowance is still too low. Confirm the token approval in your wallet, then approve the swap again.");
  }
}

function permit2TokenAddress(payload: unknown, exchange: Exchange | null, typedData: object) {
  return String(
    firstDefined(
      rawFieldDefined(typedData, ["message.permitted.token"]),
      rawFieldDefined(exchange?.quote, ["from.contract_address", "from.contractAddress"]),
      rawFieldDefined(exchange?.raw, ["quote.from.contract_address", "quote.from.contractAddress"]),
      rawFieldDefined(payload, ["token", "contract_address", "contractAddress"])
    ) || ""
  );
}

function permit2ContractAddress(payload: unknown, typedData: object) {
  return String(
    firstDefined(
      rawFieldDefined(payload, ["permit2_contract_address", "permit2ContractAddress"]),
      rawFieldDefined(typedData, ["domain.verifyingContract"])
    ) || ""
  );
}

function permit2RequiredAmount(payload: unknown, exchange: Exchange | null, typedData: object) {
  return bigintFromTokenAmount(
    firstDefined(
      rawFieldDefined(typedData, ["message.permitted.amount"]),
      rawFieldDefined(exchange?.quote, ["from.amount", "from.amount_lots", "from.amountLots"]),
      rawFieldDefined(exchange?.raw, ["quote.from.amount", "quote.from.amount_lots", "quote.from.amountLots"]),
      rawFieldDefined(payload, ["amount", "amount_lots", "amountLots"])
    )
  );
}

async function readErc20Value(provider: BrowserWalletProvider, tokenAddress: string, data: string) {
  const result = await walletRequest(provider, "eth_call", [
    {
      to: tokenAddress,
      data,
    },
    "latest",
  ]);

  return bigintFromTokenAmount(result);
}

async function waitForEvmReceipt(provider: BrowserWalletProvider, hash: string) {
  if (!hash) return false;

  for (let attempt = 0; attempt < 45; attempt += 1) {
    const receipt = await walletRequest(provider, "eth_getTransactionReceipt", [hash]).catch(() => undefined);

    if (receipt && typeof receipt === "object") {
      const status = String((receipt as { status?: unknown }).status || "").toLowerCase();
      return !status || status === "0x1";
    }

    await new Promise((resolve) => window.setTimeout(resolve, 2000));
  }

  return false;
}

async function waitForEvmReceiptStatus(
  provider: BrowserWalletProvider | null | undefined,
  hash: string,
  exchange?: Exchange | null
): Promise<"confirmed" | "failed" | "timeout"> {
  if (!hash) return "timeout";

  for (let attempt = 0; attempt < 60; attempt += 1) {
    const receipt = await readEvmReceipt(provider, hash, exchange);

    if (receipt && typeof receipt === "object") {
      const status = String((receipt as { status?: unknown }).status || "").toLowerCase();
      if (!status || status === "0x1") return "confirmed";
      if (status === "0x0") return "failed";
    }

    await sleep(2000);
  }

  return "timeout";
}

async function readEvmReceipt(
  provider: BrowserWalletProvider | null | undefined,
  hash: string,
  exchange?: Exchange | null
) {
  if (provider?.request) {
    const walletReceipt = await walletRequest(provider, "eth_getTransactionReceipt", [hash]).catch(() => undefined);
    if (walletReceipt) return walletReceipt;
  }

  for (const rpcUrl of configuredEvmRpcUrls(exchange)) {
    const receipt = await readEvmReceiptFromRpc(rpcUrl, hash);
    if (receipt) return receipt;
  }

  return undefined;
}

function configuredEvmRpcUrls(exchange?: Exchange | null) {
  return Array.from(
    new Set(
      [
        import.meta.env.VITE_EVM_RPC_URL,
        ...(String(import.meta.env.VITE_EVM_RPC_URLS || "")
          .split(",")
          .map((value) => value.trim())),
        ...publicEvmRpcUrls(exchange),
      ].filter(Boolean)
    )
  );
}

function publicEvmRpcUrls(exchange?: Exchange | null) {
  if (String(import.meta.env.VITE_ENABLE_PUBLIC_EVM_RPC || "true").toLowerCase() === "false") {
    return [];
  }

  const chainId = normalizeRpcChainId(evmNetworkForExchange(exchange || null)?.chainId);
  const urlsByChain: Record<string, string[]> = {
    "0x1": ["https://ethereum-rpc.publicnode.com", "https://cloudflare-eth.com"],
    "0xa": ["https://optimism-rpc.publicnode.com"],
    "0x38": ["https://bsc-rpc.publicnode.com"],
    "0x89": ["https://polygon-bor-rpc.publicnode.com"],
    "0x2105": ["https://base-rpc.publicnode.com"],
    "0xa4b1": ["https://arbitrum-one-rpc.publicnode.com"],
    "0xa86a": ["https://avalanche-c-chain-rpc.publicnode.com"],
    "0x32": ["https://erpc.xinfin.network"],
  };

  return urlsByChain[chainId] || [];
}

async function readEvmReceiptFromRpc(rpcUrl: string, hash: string) {
  try {
    const response = await fetch(rpcUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: Date.now(),
        method: "eth_getTransactionReceipt",
        params: [hash],
      }),
    });
    const body = await response.json();

    return body?.result || undefined;
  } catch {
    return undefined;
  }
}

function sleep(ms: number) {
  return new Promise<void>((resolve) => window.setTimeout(resolve, ms));
}

function isEvmAddress(value: string) {
  return /^0x[0-9a-fA-F]{40}$/.test(String(value || "").trim());
}

function evmAddressCallParam(address: string) {
  return String(address || "").trim().replace(/^0x/i, "").padStart(64, "0");
}

function uint256CallParam(value: bigint) {
  return value.toString(16).padStart(64, "0");
}

function bigintFromTokenAmount(value: unknown) {
  const text = String(value || "0").trim();

  try {
    if (/^0x[0-9a-f]+$/i.test(text)) return BigInt(text);
    if (/^\d+$/.test(text)) return BigInt(text);
  } catch {
    return 0n;
  }

  return 0n;
}

function formatTokenUnits(value: bigint, exchange: Exchange | null) {
  const decimals = Number(rawField(exchange?.quote, ["from.decimals"]) || 18);
  const safeDecimals = Number.isFinite(decimals) && decimals >= 0 ? Math.trunc(decimals) : 18;
  if (safeDecimals === 0) return value.toString();

  const padded = value.toString().padStart(safeDecimals + 1, "0");
  const whole = padded.slice(0, -safeDecimals) || "0";
  const fraction = safeDecimals ? padded.slice(-safeDecimals).replace(/0+$/, "") : "";

  return fraction ? `${whole}.${fraction}` : whole;
}

async function signTypedDataWithEvmWallet(
  provider: BrowserWalletProvider,
  account: string,
  typedData: object
) {
  const normalizedTypedData = normalizeTypedDataForWallet(typedData);
  const typedDataCandidates = uniqueTypedDataCandidates([
    normalizedTypedData,
    typedDataWithoutEip712DomainType(normalizedTypedData),
  ]);
  const attempts = typedDataCandidates.flatMap((typedDataCandidate) => {
    const serializedTypedData = JSON.stringify(typedDataCandidate);

    return [
      () => walletRequest(provider, "eth_signTypedData_v4", [account, serializedTypedData]),
      () => walletRequest(provider, "eth_signTypedData_v4", [account, typedDataCandidate]),
      () => walletRequest(provider, "eth_signTypedData_v4", [serializedTypedData, account]),
      () => walletRequest(provider, "eth_signTypedData_v4", [typedDataCandidate, account]),
      () => walletRequest(provider, "eth_signTypedData_v3", [account, serializedTypedData]),
      () => walletRequest(provider, "eth_signTypedData", [account, typedDataCandidate]),
      () => walletRequest(provider, "eth_signTypedData", [account, serializedTypedData]),
    ];
  });
  let lastError: unknown;

  for (const attempt of attempts) {
    try {
      return await attempt();
    } catch (err) {
      lastError = err;
      if (!shouldRetryTypedDataSigning(err)) throw err;
    }
  }

  throw new Error(walletErrorMessage(lastError) || "The wallet could not sign this typed-data approval.");
}

function shouldRetryTypedDataSigning(error: unknown) {
  const message = walletErrorMessage(error).toLowerCase();

  if (!message) return true;
  if (message.includes("reject") || message.includes("denied") || message.includes("cancel")) return false;

  return (
    message.includes("missing or invalid") ||
    message.includes("invalid param") ||
    message.includes("invalid parameters") ||
    message.includes("expected") ||
    message.includes("must be") ||
    message.includes("unsupported") ||
    message.includes("not supported") ||
    message.includes("method not found") ||
    message.includes("does not exist") ||
    message.includes("not valid json")
  );
}

async function approveWithSolanaWallet(
  provider: BrowserWalletProvider,
  payload: unknown,
  isTransaction: boolean,
  approvalType = "",
  userAddress = ""
): Promise<WalletApprovalResult> {
  if (provider.connect) await provider.connect({ onlyIfTrusted: false }).catch(() => undefined);

  if (isNativeTransferPayload(payload)) {
    return sendSolanaNativeTransfer(provider, payload);
  }

  if (approvalType.toLowerCase() === "cosign") {
    return signSolanaTransactionApproval(provider, payload, userAddress);
  }

  const transactionPayload = solanaTransactionPayload(payload, isTransaction);

  if ((isTransaction || looksLikeSolanaTransaction(payload)) && transactionPayload) {
    return sendSolanaTransaction(provider, payload, userAddress);
  }

  if (!provider.signMessage) {
    throw new Error("This Solana wallet cannot sign messages from the browser.");
  }

  const message = payloadToBytes(payload);
  const result = await provider.signMessage(message, "utf8");
  const signature = extractSignature(result);

  return {
    signature,
    signedData: signature || result,
    raw: result,
  };
}

async function approveWithGenericWallet(
  provider: BrowserWalletProvider,
  payload: unknown
): Promise<WalletApprovalResult> {
  if (!provider.request) {
    throw new Error("This wallet type is not supported for browser approvals yet.");
  }

  const result = await provider.request({
    method: "wallet_sign",
    params: [payload],
  });

  return {
    signedData: result,
    raw: result,
  };
}

async function sendSolanaTransaction(
  provider: BrowserWalletProvider,
  payload: unknown,
  userAddress = ""
): Promise<WalletApprovalResult> {
  const instructionTransaction = await bridgersSolanaInstructionTransaction(payload, userAddress);
  const transaction = instructionTransaction || solanaTransactionPayload(payload, true);

  if (!transaction) {
    throw new Error("The provider did not return a Solana transaction payload to sign.");
  }

  const attempts: Array<() => Promise<unknown>> = [];
  const parsedTransaction =
    canSerializeSolanaTransaction(transaction) ? transaction as SolanaTransactionPayload : await deserializeSolanaTransaction(transaction);
  const [serializedBytes] = canSerializeSolanaTransaction(transaction) ? [] : solanaTransactionByteCandidates(transaction);
  const serializedBase64 = serializedBytes ? bytesToBase64(serializedBytes) : "";

  if (provider.signAndSendTransaction) {
    const signAndSendTransaction = provider.signAndSendTransaction.bind(provider);

    if (parsedTransaction) {
      attempts.push(() => signAndSendTransaction(parsedTransaction));
    } else if (transaction instanceof Uint8Array) {
      attempts.push(() => signAndSendTransaction(transaction));
    }
  }

  if (provider.signTransaction && parsedTransaction) {
    attempts.push(() => signAndSendSolanaTransactionViaRpc(provider, parsedTransaction));
  }

  if (provider.request) {
    const request = provider.request;

    if (serializedBase64) {
      attempts.push(
        () =>
          request({
            method: "signAndSendTransaction",
            params: { transaction: serializedBase64, encoding: "base64" },
          })
      );
    }

    if (!serializedBase64 && typeof transaction === "string") {
      attempts.push(
        () =>
          request({
            method: "signAndSendTransaction",
            params: [transaction.trim()],
          })
      );
    }
  }

  let lastError: unknown;
  let bestError = "";

  for (const attempt of attempts) {
    try {
      const result = await attempt();
      const signature = extractSignature(result);

      return {
        signature,
        hash: signature,
        raw: result,
      };
    } catch (err) {
      lastError = err;
      const message = walletErrorMessage(err);

      if (message && message !== "Expected String") {
        bestError ||= message;
      }
    }
  }

  throw new Error(bestError || walletErrorMessage(lastError) || "The Solana wallet could not sign this transaction.");
}

async function signSolanaTransactionApproval(
  provider: BrowserWalletProvider,
  payload: unknown,
  userAddress = ""
): Promise<WalletApprovalResult> {
  const transactionPayload = solanaTransactionPayload(payload, true);

  if (!transactionPayload) {
    throw new Error("The provider did not return a Solana cosign transaction to approve.");
  }

  const transaction = await deserializeSolanaTransaction(transactionPayload);

  if (!transaction) {
    throw new Error("The provider returned a Solana cosign transaction in an unsupported format.");
  }

  const signerAddress =
    userAddress ||
    extractAddress(provider.publicKey) ||
    extractAddress(provider.selectedAddress);

  if (!signerAddress) {
    throw new Error("Connect your Solana wallet before approving this cosign transaction.");
  }

  const originalSignatures = cloneSolanaSignatures(transaction);
  const attempts: Array<() => Promise<unknown>> = [];

  if (provider.signTransaction) {
    attempts.push(() => provider.signTransaction?.(transaction) as Promise<unknown>);
  }

  if (provider.request) {
    const request = provider.request;
    attempts.push(
      () =>
        request({
          method: "signTransaction",
          params: { transaction },
        }),
      () =>
        request({
          method: "signTransaction",
          params: [transaction],
        })
    );
  }

  if (!attempts.length) {
    throw new Error("This Solana wallet cannot sign provider cosign approvals from the browser.");
  }

  let lastError: unknown;

  for (const attempt of attempts) {
    try {
      const result = await attempt();
      const signedTransaction = extractSignedSolanaTransaction(result) || transaction;
      restoreChangellyCosignSignatures(signedTransaction, originalSignatures);

      if (!hasSolanaSignatureAt(signedTransaction, 1)) {
        throw new Error("The Solana wallet did not add the required user signature.");
      }

      const transactionHex = serializeSignedSolanaTransaction(signedTransaction, "hex");
      const signature =
        solanaSignatureAt(signedTransaction, 1) ||
        extractSignature(signedTransaction) ||
        extractSignature(result);

      if (!transactionHex) {
        throw new Error("The Solana wallet did not return a signed transaction.");
      }

      return {
        signature,
        signedData: {
          transaction: transactionHex,
          user_address: signerAddress,
        },
        raw: result,
      };
    } catch (err) {
      lastError = err;
    }
  }

  throw new Error(walletErrorMessage(lastError) || "The Solana wallet could not sign this approval.");
}

async function sendSolanaNativeTransfer(
  provider: BrowserWalletProvider,
  payload: {
    kind: "native-transfer";
    to: string;
    amount: string;
    decimals?: number;
  }
): Promise<WalletApprovalResult> {
  const { PublicKey, SystemProgram, Transaction } = await import("@solana/web3.js");
  const connectResult = provider.connect
    ? await provider.connect({ onlyIfTrusted: false }).catch(() => undefined)
    : undefined;
  const fromAddress =
    extractAddress(connectResult) ||
    extractAddress(provider.publicKey) ||
    extractAddress(provider.selectedAddress);
  const lamports = decimalToBaseUnits(payload.amount, payload.decimals || 9);

  if (!fromAddress) {
    throw new Error("Connect your Solana wallet before sending.");
  }

  if (lamports <= 0n) {
    throw new Error("The transfer amount must be greater than zero.");
  }

  if (lamports > BigInt(Number.MAX_SAFE_INTEGER)) {
    throw new Error("The transfer amount is too large for this browser wallet request.");
  }

  if (!provider.signAndSendTransaction) {
    throw new Error("This Solana wallet cannot send transactions from the browser.");
  }

  const fromPubkey = new PublicKey(fromAddress);
  const toPubkey = new PublicKey(payload.to);
  const transaction = new Transaction().add(
    SystemProgram.transfer({
      fromPubkey,
      toPubkey,
      lamports: Number(lamports),
    })
  );

  transaction.feePayer = fromPubkey;
  transaction.recentBlockhash = await getSolanaRecentBlockhash();

  const result = await provider.signAndSendTransaction(transaction);
  const signature = extractSignature(result);

  return {
    signature,
    hash: signature,
    raw: result,
  };
}

async function getSolanaRecentBlockhash() {
  let lastError = "";

  try {
    const result = await getSolanaLatestBlockhash();
    const blockhash = String(result?.blockhash || "");

    if (blockhash) return blockhash;
  } catch (err) {
    lastError = walletErrorMessage(err);
  }

  const urls = solanaRpcUrls();

  if (urls.length) {
    const { Connection } = await import("@solana/web3.js");

    for (const url of urls) {
      try {
        return (await new Connection(url, "confirmed").getLatestBlockhash()).blockhash;
      } catch (err) {
        lastError = walletErrorMessage(err);
      }
    }
  }

  throw new Error(lastError || "Could not fetch a Solana blockhash.");
}

function solanaRpcUrls() {
  const configured = [
    import.meta.env.VITE_SOLANA_RPC_URL,
    ...(String(import.meta.env.VITE_SOLANA_RPC_URLS || "")
      .split(",")
      .map((url) => url.trim())),
    "https://api.mainnet-beta.solana.com",
  ].filter(Boolean);

  return Array.from(new Set(configured));
}

async function deserializeSolanaTransaction(value: unknown): Promise<SolanaTransactionPayload | null> {
  try {
    const { Transaction, VersionedTransaction } = await import("@solana/web3.js");
    const candidates = solanaTransactionByteCandidates(value);

    for (const bytes of candidates) {
      const isVersioned = (bytes[0] & 0x80) !== 0;

      if (!isVersioned) {
        try {
          return Transaction.from(bytes);
        } catch {
          try {
            return VersionedTransaction.deserialize(bytes);
          } catch {
            // Try the next encoding candidate.
          }
        }
      } else {
        try {
          return VersionedTransaction.deserialize(bytes);
        } catch {
          try {
            return Transaction.from(bytes);
          } catch {
            // Try the next encoding candidate.
          }
        }
      }
    }

    return null;
  } catch {
    return null;
  }
}

async function bridgersSolanaInstructionTransaction(
  payload: unknown,
  userAddress = ""
): Promise<SolanaTransactionPayload | null> {
  const bundle = bridgersSolanaInstructionBundle(payload);

  if (!bundle) return null;

  try {
    const { PublicKey, Transaction, TransactionInstruction } = await import("@solana/web3.js");
    const transaction = new Transaction();
    const payerAddress = userAddress || extractAddress(rawField(payload, ["fromAddress", "userAddr", "sourceAddress"]));

    if (payerAddress) transaction.feePayer = new PublicKey(payerAddress);

    transaction.recentBlockhash = await getSolanaRecentBlockhash();

    bundle.tx.forEach((instruction) => {
      const programId = new PublicKey(String(instruction.programId || ""));
      const keys = (instruction.keys || []).map((key) => ({
        pubkey: new PublicKey(String(key.pubkey || "")),
        isSigner: Boolean(key.isSigner),
        isWritable: Boolean(key.isWritable),
      }));
      const data =
        Array.isArray(instruction.data)
          ? Uint8Array.from(instruction.data.map(Number))
          : typeof instruction.data === "string"
            ? payloadToBytes(instruction.data)
            : new Uint8Array();

      transaction.add(
        new TransactionInstruction({
          keys,
          programId,
          data: data as never,
        })
      );
    });

    const signerSignature = solanaSignatureBytes(bundle.signer);
    const signerPublicKey = bridgersAdditionalSigner(bundle, payerAddress);

    if (signerSignature && signerPublicKey) {
      try {
        transaction.addSignature(new PublicKey(signerPublicKey), signerSignature as never);
      } catch {
        // Some Bridgers responses return a helper signer that is already represented in the instruction data.
      }
    }

    return transaction;
  } catch {
    return null;
  }
}

function bridgersSolanaInstructionBundle(payload: unknown): BridgersSolanaInstructionBundle | null {
  const tx = rawField(payload, ["tx", "txData.tx"]);

  if (!Array.isArray(tx)) return null;

  const instructions = tx.filter((item): item is BridgersSolanaInstruction =>
    Boolean(item && typeof item === "object" && "programId" in item && "keys" in item)
  );

  if (!instructions.length || instructions.length !== tx.length) return null;

  return {
    tx: instructions,
    signer: rawField(payload, ["signer", "txData.signer"]),
  };
}

function bridgersAdditionalSigner(bundle: BridgersSolanaInstructionBundle, userAddress = "") {
  const normalizedUser = userAddress.trim();
  const signerKey = bundle.tx
    .flatMap((instruction) => instruction.keys || [])
    .find((key) => key.isSigner && key.pubkey && String(key.pubkey).trim() !== normalizedUser);

  return signerKey?.pubkey || "";
}

function solanaSignatureBytes(value: unknown) {
  if (value instanceof Uint8Array && value.length === 64) return value;
  if (Array.isArray(value) && value.length === 64) return Uint8Array.from(value.map(Number));
  if (typeof value !== "string") return null;

  const text = value.trim();

  if (/^\d+(,\d+){63}$/.test(text)) {
    return Uint8Array.from(text.split(",").map(Number));
  }

  return solanaTransactionByteCandidates(text).find((bytes) => bytes.length === 64) || null;
}

async function signAndSendSolanaTransactionViaRpc(
  provider: BrowserWalletProvider,
  transaction: SolanaTransactionPayload
) {
  if (!provider.signTransaction) {
    throw new Error("This Solana wallet cannot sign transactions from the browser.");
  }

  const signedResult = await provider.signTransaction(transaction);
  const signedTransaction = extractSignedSolanaTransaction(signedResult) || transaction;
  const signature = await sendRawSolanaTransaction(signedTransaction);

  return {
    signature,
    hash: signature,
    raw: signedResult,
  };
}

async function sendRawSolanaTransaction(transaction: unknown) {
  const bytes = serializeSolanaTransactionForNetwork(transaction);

  if (!bytes) {
    throw new Error("The wallet did not return a signed Solana transaction.");
  }

  const { Connection } = await import("@solana/web3.js");
  let lastError = "";

  for (const url of solanaRpcUrls()) {
    try {
      return await new Connection(url, "confirmed").sendRawTransaction(bytes, {
        maxRetries: 3,
        skipPreflight: false,
      });
    } catch (err) {
      lastError = walletErrorMessage(err);
    }
  }

  throw new Error(lastError || "Could not broadcast the signed Solana transaction.");
}

function serializeSolanaTransactionForNetwork(transaction: unknown) {
  if (!canSerializeSolanaTransaction(transaction)) return null;

  const serialize = (transaction as { serialize: (options?: unknown) => Uint8Array }).serialize.bind(transaction);

  try {
    return serialize({ requireAllSignatures: true, verifySignatures: false });
  } catch {
    try {
      return serialize({ requireAllSignatures: false, verifySignatures: false });
    } catch {
      return null;
    }
  }
}

function extractSignedSolanaTransaction(value: unknown): SolanaTransactionPayload | null {
  if (!value || typeof value !== "object") return null;

  if (canSerializeSolanaTransaction(value)) {
    return value as SolanaTransactionPayload;
  }

  return (
    extractSignedSolanaTransaction(rawField(value, ["transaction", "signedTransaction", "result"])) ||
    null
  );
}

function canSerializeSolanaTransaction(value: unknown) {
  return Boolean(value && typeof value === "object" && typeof (value as { serialize?: unknown }).serialize === "function");
}

function serializeSignedSolanaTransaction(transaction: unknown, sourcePayload: unknown) {
  if (!canSerializeSolanaTransaction(transaction)) return "";

  const serialize = (transaction as { serialize: (options?: unknown) => Uint8Array }).serialize.bind(transaction);
  let bytes: Uint8Array;

  try {
    bytes = serialize({ requireAllSignatures: false, verifySignatures: false });
  } catch {
    bytes = serialize();
  }

  return sourcePayload === "hex" || shouldUseHexSolanaPayload(sourcePayload) ? bytesToHex(bytes) : bytesToBase64(bytes);
}

function cloneSolanaSignatures(transaction: unknown) {
  const signatures = solanaSignatures(transaction);
  return signatures.map((signature) =>
    signature instanceof Uint8Array ? new Uint8Array(signature) : signature
  );
}

function restoreChangellyCosignSignatures(transaction: unknown, originalSignatures: unknown[]) {
  const signatures = solanaSignatures(transaction);

  if (!signatures.length) return;

  if (originalSignatures[0] instanceof Uint8Array) {
    signatures[0] = new Uint8Array(originalSignatures[0]);
  }

  if (signatures.length > 2 && originalSignatures[2] instanceof Uint8Array) {
    signatures[2] = new Uint8Array(originalSignatures[2]);
  }
}

function solanaSignatureAt(transaction: unknown, index: number) {
  const signature = solanaSignatureBytesAt(transaction, index);
  return signature ? bytesToBase64(signature) : "";
}

function hasSolanaSignatureAt(transaction: unknown, index: number) {
  const signature = solanaSignatureBytesAt(transaction, index);
  return Boolean(signature?.some(Boolean));
}

function solanaSignatureBytesAt(transaction: unknown, index: number) {
  const signature = solanaSignatures(transaction)[index];

  if (signature instanceof Uint8Array) return signature;

  return solanaSignatureBytes(rawField(signature, ["signature"]));
}

function solanaSignatures(transaction: unknown): unknown[] {
  if (!transaction || typeof transaction !== "object") return [];

  const signatures = (transaction as { signatures?: unknown }).signatures;
  return Array.isArray(signatures) ? signatures : [];
}

function solanaTransactionByteCandidates(value: unknown) {
  const candidates: Uint8Array[] = [];
  const seen = new Set<string>();
  const add = (bytes: Uint8Array | null | undefined) => {
    if (!bytes?.length) return;

    const key = bytesToHex(bytes);
    if (seen.has(key)) return;

    seen.add(key);
    candidates.push(bytes);
  };

  if (value instanceof Uint8Array) {
    add(value);
    return candidates;
  }

  if (Array.isArray(value)) {
    if (value.every((item) => Number.isFinite(Number(item)))) {
      add(new Uint8Array(value.map(Number)));
    }
    return candidates;
  }

  if (typeof value !== "string") return candidates;

  const text = value.trim();

  if (!text) return candidates;

  if (/^0x[0-9a-f]+$/i.test(text) || (/^[0-9a-f]+$/i.test(text) && text.length % 2 === 0 && text.length > 32)) {
    add(hexToBytes(text));
  }

  if (/^\[[\d,\s]+\]$/.test(text)) {
    try {
      add(new Uint8Array(JSON.parse(text).map(Number)));
    } catch {
      // Keep trying other encodings.
    }
  }

  add(tryDecodeBase64ToBytes(text));
  add(tryDecodeBase58ToBytes(text));

  return candidates;
}

async function walletRequest(provider: BrowserWalletProvider, method: string, params?: unknown) {
  if (!provider.request) throw new Error("This wallet is not available in your browser.");
  return provider.request(params === undefined ? { method } : { method, params });
}

function decimalToBaseUnits(amount: string, decimals = 18) {
  const [whole = "0", fraction = ""] = String(amount || "0").trim().split(".");
  const normalizedWhole = whole.replace(/[^\d]/g, "") || "0";
  const normalizedFraction = fraction.replace(/[^\d]/g, "").slice(0, decimals).padEnd(decimals, "0");
  const scale = 10n ** BigInt(decimals);

  return BigInt(normalizedWhole) * scale + BigInt(normalizedFraction || "0");
}

function decimalToHexUnits(amount: string, decimals = 18) {
  return `0x${decimalToBaseUnits(amount, decimals).toString(16)}`;
}

function normalizeEvmTransaction(payload: unknown, from: string) {
  if (isNativeTransferPayload(payload)) {
    return {
      from,
      to: payload.to,
      value: decimalToHexUnits(payload.amount, payload.decimals || 18),
    };
  }

  const txSource = rawField(payload, ["tx", "transaction", "txData"]) || payload;

  if (!txSource || typeof txSource !== "object") {
    throw new Error("The provider did not return an EVM transaction payload to sign.");
  }

  const source = txSource as Record<string, unknown>;
  const tx: Record<string, unknown> = {};

  ["to", "from", "data", "value", "gas", "gasLimit", "gasPrice", "maxFeePerGas", "maxPriorityFeePerGas", "nonce", "chainId"].forEach((key) => {
    if (source[key] !== undefined && source[key] !== null && source[key] !== "") {
      tx[key] = source[key];
    }
  });

  delete tx.chainId;

  if (!tx.from && from) tx.from = from;
  if (!tx.to && source.contractAddress) tx.to = source.contractAddress;
  if (!tx.data && source.callData) tx.data = source.callData;

  if (!tx.to && !tx.data) {
    throw new Error("The EVM transaction payload is missing destination and calldata.");
  }

  return tx;
}

function looksLikeEvmTransaction(payload: unknown) {
  if (isNativeTransferPayload(payload)) return true;

  const txSource = rawField(payload, ["tx", "transaction", "txData"]) || payload;

  return Boolean(
    txSource &&
      typeof txSource === "object" &&
      ("to" in txSource || "data" in txSource || "callData" in txSource || "value" in txSource)
  );
}

function isTransactionApproval(approvalType: string, payload: unknown) {
  const type = approvalType.toLowerCase();

  if (["cosign", "message", "signature", "sign"].includes(type)) return false;
  if (isNativeTransferPayload(payload)) return true;
  if (type === "transaction" || type === "tx") return true;

  return looksLikeEvmTransaction(payload) || looksLikeSolanaTransaction(payload);
}

function solanaTransactionPayload(payload: unknown, includeString = false) {
  return firstPresent(
    rawField(payload, [
      "transaction",
      "serializedTransaction",
      "rawTransaction",
      "tx",
      "txData.transaction",
      "txData.serializedTransaction",
      "txData.rawTransaction",
      "txData.tx",
      "txData.data",
    ]),
    includeString && typeof payload === "string" ? payload : undefined
  );
}

function looksLikeSolanaTransaction(payload: unknown) {
  if (isNativeTransferPayload(payload)) return true;

  return Boolean(solanaTransactionPayload(payload));
}

function isNativeTransferPayload(value: unknown): value is {
  kind: "native-transfer";
  to: string;
  amount: string;
  decimals?: number;
} {
  return Boolean(
    value &&
      typeof value === "object" &&
      (value as Record<string, unknown>).kind === "native-transfer" &&
      typeof (value as Record<string, unknown>).to === "string" &&
      typeof (value as Record<string, unknown>).amount === "string"
  );
}

function transferPayloadDestination(value: unknown) {
  return isNativeTransferPayload(value) ? value.to : "";
}

function normalizeSignPayload(payload: unknown) {
  return rawField(payload, ["typedData", "typed_data", "data", "message", "paramsToSign"]) || payload;
}

function normalizeChangellyPermit2Payload(payload: unknown, exchange: Exchange | null) {
  if (!payload || typeof payload !== "object") return undefined;

  const approvalType = String(exchange?.approvalType || "").toLowerCase();
  if (approvalType && approvalType !== "permit2") return undefined;

  const directTypedData = rawField(payload, ["typedData", "typed_data"]);
  if (directTypedData && typeof directTypedData === "object" && hasTypedDataShape(directTypedData)) {
    return normalizeTypedDataForWallet(directTypedData);
  }

  const additionalData =
    rawField(payload, ["additional_data", "additionalData"]) ||
    rawField(directTypedData, ["additional_data", "additionalData"]);
  if (!additionalData || typeof additionalData !== "object") return undefined;

  const domain = rawField(additionalData, ["domain"]);
  const types = rawField(additionalData, ["types"]);
  const quote = firstPresent(
    exchange?.quote,
    rawField(exchange?.raw, ["quote"]),
    rawField(exchange?.raw, ["rawQuote"])
  );
  const fromQuote = rawField(quote, ["from"]);
  const token = String(
    firstPresent(
      rawField(fromQuote, ["contract_address", "contractAddress"]),
      rawField(payload, ["token", "contract_address", "contractAddress"])
    ) || ""
  );
  const amount = String(
    firstPresent(
      rawField(fromQuote, ["amount", "amount_lots", "amountLots"]),
      rawField(payload, ["amount", "amount_lots", "amountLots"])
    ) || ""
  );
  const spender = String(
    firstPresent(
      rawField(payload, ["escrow_contract_address", "escrowContractAddress", "spender"]),
      rawField(additionalData, ["spender"])
    ) || ""
  );
  const nonce = firstDefined(rawFieldDefined(payload, ["nonce"]), rawFieldDefined(additionalData, ["nonce"]));
  const deadline = firstDefined(
    rawFieldDefined(payload, ["deadline_secs", "deadlineSecs", "deadline"]),
    rawFieldDefined(additionalData, ["deadline_secs", "deadlineSecs", "deadline"]),
    exchange?.deadlineAt,
    rawFieldDefined(exchange?.raw, ["deadline_secs", "deadlineSecs", "expires_at", "expiresAt"])
  );
  const witness = firstPresent(
    rawField(additionalData, ["witness"]),
    {
      resolverDepositAddress: rawField(payload, ["resolver_deposit_address", "resolverDepositAddress"]),
      secretHash: firstPresent(rawField(additionalData, ["secretHash", "secret_hash"]), rawField(exchange?.raw, ["secret_hash", "secretHash"])),
      deadline,
    }
  );
  const preparedTypes =
    types && typeof types === "object"
      ? types
      : {
          PermitWitnessTransferFrom: [
            { name: "permitted", type: "TokenPermissions" },
            { name: "spender", type: "address" },
            { name: "nonce", type: "uint256" },
            { name: "deadline", type: "uint256" },
            { name: "witness", type: "DepositWitness" },
          ],
          TokenPermissions: [
            { name: "token", type: "address" },
            { name: "amount", type: "uint256" },
          ],
          DepositWitness: [
            { name: "resolverDepositAddress", type: "address" },
            { name: "secretHash", type: "bytes32" },
            { name: "deadline", type: "uint256" },
          ],
        };
  const message = firstPresent(
    rawField(additionalData, ["message"]),
    token && amount && spender && nonce !== undefined && deadline !== undefined
      ? {
          permitted: { token, amount: normalizeTypedDataNumber(amount) },
          spender,
          nonce: normalizeTypedDataNumber(nonce),
          deadline: normalizeTypedDataNumber(deadline),
          witness: normalizePermit2Witness(witness, deadline),
        }
      : undefined
  );

  if (!domain || !preparedTypes || !message) return undefined;

  return normalizeTypedDataForWallet({
    domain,
    types: preparedTypes,
    primaryType: String(rawField(additionalData, ["primaryType"]) || "PermitWitnessTransferFrom"),
    message,
  });
}

function normalizePermit2Witness(witness: unknown, fallbackDeadline: unknown) {
  if (!witness || typeof witness !== "object") return witness;

  const record = { ...(witness as Record<string, unknown>) };
  const deadline = firstDefined(rawFieldDefined(record, ["deadline"]), fallbackDeadline);

  if (deadline !== undefined) {
    record.deadline = normalizeTypedDataNumber(deadline);
  }

  return record;
}

function normalizeTypedDataForWallet(value: object) {
  const typedData = { ...(value as Record<string, unknown>) };

  if (typedData.types && typeof typedData.types === "object") {
    typedData.types = withEip712DomainType(typedData.types, typedData.domain);
  }

  if (typedData.message && typeof typedData.message === "object") {
    typedData.message = normalizeTypedDataMessage(typedData.message);
  }

  return typedData;
}

function withEip712DomainType(types: object, domain: unknown) {
  if ("EIP712Domain" in types) return types;
  if (!domain || typeof domain !== "object") return types;

  const domainFields = [
    ["name", "string"],
    ["version", "string"],
    ["chainId", "uint256"],
    ["verifyingContract", "address"],
    ["salt", "bytes32"],
  ]
    .filter(([name]) => hasValue((domain as Record<string, unknown>)[name]))
    .map(([name, type]) => ({ name, type }));

  return {
    EIP712Domain: domainFields,
    ...(types as Record<string, unknown>),
  };
}

function typedDataWithoutEip712DomainType(value: Record<string, unknown>) {
  if (!value.types || typeof value.types !== "object" || !("EIP712Domain" in value.types)) {
    return value;
  }

  return {
    ...value,
    types: withoutEip712DomainType(value.types),
  };
}

function withoutEip712DomainType(types: object) {
  const nextTypes: Record<string, unknown> = {};

  Object.entries(types as Record<string, unknown>).forEach(([key, value]) => {
    if (key !== "EIP712Domain") nextTypes[key] = value;
  });

  return nextTypes;
}

function uniqueTypedDataCandidates(values: Record<string, unknown>[]) {
  const seen = new Set<string>();
  const candidates: Record<string, unknown>[] = [];

  values.forEach((value) => {
    const key = JSON.stringify(value);

    if (!seen.has(key)) {
      seen.add(key);
      candidates.push(value);
    }
  });

  return candidates;
}

function normalizeTypedDataMessage(value: unknown): unknown {
  if (typeof value === "number" || typeof value === "bigint") {
    return normalizeTypedDataNumber(value);
  }

  if (Array.isArray(value)) {
    return value.map(normalizeTypedDataMessage);
  }

  if (value && typeof value === "object") {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>).map(([key, fieldValue]) => [
        key,
        normalizeTypedDataMessage(fieldValue),
      ])
    );
  }

  return value;
}

function normalizeTypedDataNumber(value: unknown) {
  if (typeof value === "bigint") return value.toString();
  if (typeof value === "number" && Number.isFinite(value)) return Math.trunc(value).toString();
  if (typeof value === "string") {
    const text = value.trim();
    if (/^0x[0-9a-f]+$/i.test(text)) return BigInt(text).toString();

    return text;
  }

  return value;
}

function hasTypedDataShape(value: object) {
  return "domain" in value && "types" in value && "message" in value;
}

function firstDefined<T>(...values: T[]) {
  for (const value of values) {
    if (isDefinedValue(value)) return value;
  }

  return undefined;
}

function firstPresent<T>(...values: T[]) {
  for (const value of values) {
    if (hasValue(value)) return value;
  }

  return undefined;
}

function rawFieldDefined(source: unknown, paths: string[]) {
  if (!source || typeof source !== "object") return undefined;

  for (const path of paths) {
    const value = path
      .split(".")
      .reduce<unknown>((current, key) => {
        if (!current || typeof current !== "object") return undefined;
        return (current as Record<string, unknown>)[key];
      }, source);

    if (isDefinedValue(value)) return value;
  }

  return undefined;
}

function rawField(source: unknown, paths: string[]) {
  if (!source || typeof source !== "object") return undefined;

  for (const path of paths) {
    const value = path
      .split(".")
      .reduce<unknown>((current, key) => {
        if (!current || typeof current !== "object") return undefined;
        return (current as Record<string, unknown>)[key];
      }, source);

    if (hasValue(value)) return value;
  }

  return undefined;
}

function isDefinedValue(value: unknown) {
  if (value === null || value === undefined) return false;
  if (typeof value === "string") return value.trim() !== "";

  return true;
}

function extractAddress(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (Array.isArray(value)) return value.map(extractAddress).find(Boolean) || "";
  if (typeof value !== "object") return "";

  const record = value as Record<string, unknown>;
  return String(record.address || record.selectedAddress || record.publicKey || "");
}

function payloadToBytes(payload: unknown) {
  const value =
    typeof payload === "string"
      ? payload
      : typeof payload === "object" && payload
        ? rawField(payload, ["message", "data", "payload", "paramsToSign"]) || payload
        : payload;
  const text = typeof value === "string" ? value : JSON.stringify(value || "");

  if (/^0x[0-9a-f]+$/i.test(text)) return hexToBytes(text);
  return new TextEncoder().encode(text);
}

function hexToBytes(hex: string) {
  const cleanHex = hex.replace(/^0x/i, "");
  const bytes = new Uint8Array(cleanHex.length / 2);

  for (let index = 0; index < bytes.length; index += 1) {
    bytes[index] = parseInt(cleanHex.slice(index * 2, index * 2 + 2), 16);
  }

  return bytes;
}

function tryDecodeBase64ToBytes(value: string) {
  if (!isLikelyBase64(value) && !isLikelyBase64Url(value)) return null;

  try {
    return decodeBase64ToBytes(value);
  } catch {
    return null;
  }
}

function decodeBase64ToBytes(value: string) {
  const normalized = value
    .trim()
    .replace(/-/g, "+")
    .replace(/_/g, "/");
  const padded = normalized.padEnd(normalized.length + ((4 - (normalized.length % 4)) % 4), "=");
  const binary = window.atob(padded);
  const bytes = new Uint8Array(binary.length);

  for (let index = 0; index < binary.length; index += 1) {
    bytes[index] = binary.charCodeAt(index);
  }

  return bytes;
}

function isLikelyBase64(value: string) {
  const text = value.trim();
  return text.length > 32 && /^[A-Za-z0-9+/]+={0,2}$/.test(text) && text.length % 4 !== 1;
}

function isLikelyBase64Url(value: string) {
  const text = value.trim();
  return text.length > 32 && /^[A-Za-z0-9_-]+={0,2}$/.test(text) && /[-_]/.test(text) && text.length % 4 !== 1;
}

function isLikelyBase58(value: string) {
  const text = value.trim();
  return text.length > 32 && /^[1-9A-HJ-NP-Za-km-z]+$/.test(text);
}

function tryDecodeBase58ToBytes(value: string) {
  if (!isLikelyBase58(value)) return null;

  const alphabet = "123456789ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz";
  const bytes = [0];

  for (const char of value.trim()) {
    const digit = alphabet.indexOf(char);
    if (digit < 0) return null;

    let carry = digit;

    for (let index = 0; index < bytes.length; index += 1) {
      carry += bytes[index] * 58;
      bytes[index] = carry & 0xff;
      carry >>= 8;
    }

    while (carry > 0) {
      bytes.push(carry & 0xff);
      carry >>= 8;
    }
  }

  for (const char of value.trim()) {
    if (char !== "1") break;
    bytes.push(0);
  }

  return new Uint8Array(bytes.reverse());
}

function bytesToBase64(bytes: Uint8Array) {
  let binary = "";

  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });

  return window.btoa(binary);
}

function bytesToHex(bytes: Uint8Array) {
  return Array.from(bytes)
    .map((byte) => byte.toString(16).padStart(2, "0"))
    .join("");
}

function shouldUseHexSolanaPayload(value: unknown): boolean {
  if (typeof value !== "string") return false;

  const text = value.trim();
  return /^0x[0-9a-f]+$/i.test(text) || (/^[0-9a-f]+$/i.test(text) && text.length % 2 === 0 && text.length > 32);
}

function extractSignature(value: unknown): string {
  if (!value) return "";
  if (typeof value === "string") return value;
  if (value instanceof Uint8Array) return bytesToBase64(value);
  if (Array.isArray(value)) return value.map(extractSignature).find(Boolean) || "";
  if (typeof value !== "object") return "";

  const record = value as Record<string, unknown>;
  return (
    extractSignature(record.signature) ||
    extractSignature(record.signatures) ||
    extractSignature(record.txid) ||
    extractSignature(record.hash) ||
    extractSignature(record.result)
  );
}

function walletErrorMessage(error: unknown) {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    return String(record.message || record.error || "");
  }

  return String(error || "");
}

function shortHash(hash: string) {
  if (hash.length <= 16) return hash;
  return `${hash.slice(0, 8)}...${hash.slice(-6)}`;
}

function formatDisplayAmount(value: string, ticker: string, network: string, isDefi: boolean) {
  const text = String(value || "0").trim();
  if (!isDefi || !/^\d+$/.test(text) || text.length < 7) return text;

  const decimals = decimalsForDisplay(ticker, network);
  if (!decimals) return text;

  const padded = text.padStart(decimals + 1, "0");
  const whole = padded.slice(0, -decimals) || "0";
  const fraction = padded.slice(-decimals).replace(/0+$/, "");
  const formatted = fraction ? `${whole}.${fraction}` : whole;

  return formatted.replace(/(\.\d{10})\d+$/, "$1");
}

function decimalsForDisplay(ticker: string, network: string) {
  const key = `${ticker || ""} ${network || ""}`.toLowerCase();

  if (key.includes("sol")) return 9;
  if (key.includes("btc")) return 8;
  if (key.includes("usdt") || key.includes("usdc")) return 6;
  if (
    key.includes("eth") ||
    key.includes("ethereum") ||
    key.includes("bnb") ||
    key.includes("bsc") ||
    key.includes("polygon") ||
    key.includes("matic") ||
    key.includes("arbitrum") ||
    key.includes("optimism") ||
    key.includes("base") ||
    key.includes("avalanche") ||
    key.includes("avax")
  ) {
    return 18;
  }

  return 0;
}

/* ========================================================= */
/* STEP NODE */
/* ========================================================= */

function StepNode({
  completed,
  active,
  number,
}: {
  completed?: boolean;
  active?: boolean;
  number: string;
}) {

  if (completed) {
    return (
      <div className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#2563EB] text-white shadow-[0_4px_10px_rgba(37,99,235,0.2)] transition-all duration-300">
        ✓
      </div>
    );
  }

  if (active) {
    return (
      <div className="relative z-10 h-8 w-8 shrink-0 rounded-full border-[3px] border-[#2563EB] bg-white transition-all duration-300" />
    );
  }

  return (
    <div className="relative z-10 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#F1F5F9] text-[15px] font-semibold text-[#64748B] transition-all duration-300">
      {number}
    </div>
  );
}

/* ========================================================= */
/* INFO ROW */
/* ========================================================= */

function InfoRow({
  label,
  value,
}: {
  label: string;
  value: string;
}) {
  return (
    <div className="flex items-center justify-between gap-6">

      <span className="text-[17px] text-[#64748B]">
        {label}
      </span>

      <span className="text-right text-[17px] font-semibold capitalize text-[#0F172A] break-all">
        {value}
      </span>

    </div>
  );
}

function CoinIcon({
  ticker,
  network,
  size,
}: {
  ticker: string;
  network: string;
  size: "sm" | "md";
}) {
  const [sourceIndex, setSourceIndex] = useState(0);
  const cleanTicker = ticker?.toLowerCase() || "";
  const cleanNetwork = network?.toLowerCase() || cleanTicker;

  const className = size === "sm" ? "h-7 w-7 text-[11px]" : "h-9 w-9 text-[12px]";
  const networkAliases: Record<string, string[]> = {
    arbitrum: ["arb"],
    avalanche: ["avaxc"],
    bsc: ["bep20", "bnb"],
    ethereum: ["eth", "erc20"],
    eth: ["erc20"],
    matic: ["poly", "polygon"],
    optimism: ["op"],
    polygon: ["poly", "matic"],
    solana: ["sol", "spl"],
    tron: ["trx", "trc20"],
  };
  const networks = Array.from(new Set([cleanNetwork, ...(networkAliases[cleanNetwork] || [])]));
  const baseTicker =
    cleanTicker === "usdton" || cleanTicker.startsWith("usdt")
      ? "usdt"
      : cleanTicker.startsWith("usdc")
        ? "usdc"
        : cleanTicker;
  const keys = Array.from(
    new Set([
      ...networks.map((networkKey) => `${baseTicker}${networkKey}`),
      cleanTicker,
      baseTicker,
    ].filter(Boolean))
  );
  const sources = [
    ...keys.map((key) => `/currencies-logo/${key}.svg`),
    ...keys.map((key) => `https://changelly.com/icons/${key}.svg`),
  ];
  const source = sources[sourceIndex];

  useEffect(() => {
    setSourceIndex(0);
  }, [cleanTicker, cleanNetwork]);

  if (!source) {
    return (
      <div
        className={`flex shrink-0 items-center justify-center rounded-full bg-[#EAF1FB] font-bold uppercase text-[#2563EB] ${className}`}
      >
        {cleanTicker.slice(0, 2)}
      </div>
    );
  }

  return (
    <img
      src={source}
      alt={`${cleanTicker}-${cleanNetwork}`}
      onError={() => setSourceIndex((index) => index + 1)}
      className={`shrink-0 rounded-full bg-[#EAF1FB] ${className}`}
    />
  );
}
