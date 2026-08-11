import { ChevronDown } from "lucide-react";

import type { DefiProvider } from "../types";

const defiProviderOptions: Array<{ value: DefiProvider; label: string }> = [
  { value: "auto", label: "Automatic" },
  { value: "changellydefi", label: "Changelly DeFi" },
  { value: "xswap", label: "XSwap" },
  { value: "gmx", label: "GMX" },
  { value: "sideshift", label: "SideShift" },
  { value: "sushi", label: "Sushi Swap" },
  { value: "bridgers", label: "Bridgers" },
  { value: "omnibridge", label: "OmniBridge" },
];

type DefiProviderSelectProps = {
  value: DefiProvider;
  onChange: (value: DefiProvider) => void;
  disabled?: boolean;
};

export default function DefiProviderSelect({
  value,
  onChange,
  disabled = false,
}: DefiProviderSelectProps) {
  return (
    <div className="relative w-full min-w-[180px] sm:w-[210px]">
      <select
        aria-label="DeFi provider"
        value={value}
        disabled={disabled}
        onChange={(event) => onChange(event.target.value as DefiProvider)}
        className="
          h-11 w-full appearance-none
          rounded-[14px]
          border border-[#22365C]
          bg-[#0F1B35]
          px-3 pr-9
          text-[14px]
          font-extrabold
          text-[#DDE7FF]
          outline-none
          transition
          hover:border-[#3B62A8]
          focus:border-[#2563EB]
          disabled:cursor-not-allowed
          disabled:bg-[#172843]
          disabled:text-[#52678F]
        "
      >
        {defiProviderOptions.map((option) => (
          <option key={option.value} value={option.value}>
            {option.label}
          </option>
        ))}
      </select>

      <ChevronDown
        size={16}
        className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-[#8FA6D1]"
      />
    </div>
  );
}
