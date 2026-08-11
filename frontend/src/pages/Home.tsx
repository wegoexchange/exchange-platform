import { useState } from "react";
import CurrencySelect from "../components/CurrencySelect";
import { useCurrencies } from "../hooks/useCurrencies";
import { useEstimate } from "../hooks/useEstimate";
import { Currency } from "../types";
import { useRanges } from "../hooks/useRanges";
import { isPositiveAmount } from "../utils/PairLogic";

export default function Home() {
  const { currencies, loading } = useCurrencies();

  const [from, setFrom] = useState<Currency | null>(null);
  const [to, setTo] = useState<Currency | null>(null);

  const [amount, setAmount] = useState<string>("");

  // floating / fixed toggle
  const [isFixedRate, setIsFixedRate] = useState(false);
  const [isReverse] = useState(false);

  const { estimate } = useEstimate({
    from,
    to,
    amount,
    fixed: isFixedRate,
    reverse: isReverse
  });

  const range = useRanges({
    from, 
    to
  });

  function handleSwap() {
    if (!from || !to) return;
    setFrom(to);
    setTo(from);
  }

  return (
    <div className="min-h-screen bg-[#f5f7fb] flex items-center justify-center p-6">
      <div className="w-full max-w-lg space-y-3">

        {/* ===================== YOU SEND ===================== */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between p-4">

          {/* LEFT */}
          <div className="flex-1 pr-3">
            <p className="text-xs text-gray-400 mb-1">You send</p>

            <input
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              placeholder="0.00"
              className="text-2xl font-semibold outline-none w-full"
            />

            <p className="text-xs text-gray-400 mt-1">
              ≈ ${estimate?.fromUsd ?? "0.00"}
            </p>
          </div>

          {/* RIGHT - currency selector */}
          
          <CurrencySelect
            value={from}
            currencies={currencies}
            onChange={setFrom}
            loading={loading}
          />
          
        </div>

        {/* ===================== Range ===================== */}
        {amount === "" && range.ranges && isPositiveAmount(String(range.ranges.min ?? "")) && (
          <div className="flex justify-between w-full px-2 py-1 bg-red-100 text-red-600 rounded">
            <span>Min Amount</span>
            <span>{range.ranges.min}</span>
          </div>
        )}

        {/* ===================== RATE ROW ===================== */}
        <div className="flex items-center justify-between px-2 py-1">

          <div className="flex items-center gap-2 text-sm text-gray-500">
            <button
              onClick={() => setIsFixedRate((p) => !p)}
              className="w-8 h-8 flex items-center justify-center rounded-full bg-white shadow-sm border"
            >
              {isFixedRate ? "🔒" : "🔓"}
            </button>

            <span>
              {isFixedRate ? "Fixed rate" : "Floating rate"}
            </span>
          </div>

          {/* swap icon */}
          <button
            onClick={handleSwap}
            className="w-9 h-9 flex items-center justify-center bg-white border rounded-full shadow-sm hover:scale-105 transition"
          >
            ⇅
          </button>
        </div>

        {/* ===================== YOU GET ===================== */}
        <div className="bg-white rounded-2xl shadow-sm border border-gray-100 flex items-center justify-between p-4">

          {/* LEFT */}
          <div className="flex-1 pr-3">
            <p className="text-xs text-gray-400 mb-1">You get</p>

            <div className="text-2xl font-semibold text-gray-800">
              {estimate?.estimatedAmount ?? "0.00"}
            </div>

            <p className="text-xs text-gray-400 mt-1">
              ≈ ${estimate?.toUsd ?? "0.00"}
            </p>
          </div>

          {/* RIGHT */}
          
          <CurrencySelect
            value={to}
            currencies={currencies}
            onChange={setTo}
            loading={loading}
          />
          
        </div>

        {/* ===================== ACTION BUTTON ===================== */}
        <button
          disabled={!from || !to || !amount}
          className="w-full mt-2 bg-indigo-600 text-white py-3 rounded-xl font-semibold disabled:opacity-40 hover:bg-indigo-700 transition"
        >
          Swap
        </button>

      </div>
    </div>
  );
}
