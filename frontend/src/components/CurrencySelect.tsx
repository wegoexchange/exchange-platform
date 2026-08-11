import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Check, ChevronDown, Search, X } from "lucide-react";

import { Currency } from "../types";

interface Props {
  value: Currency | null;
  currencies: Currency[];
  onChange: (currency: Currency) => void;
  availableTickers?: string[];
  loading?: boolean;
  preserveOrder?: boolean;
}

const norm = (v?: string) => (v || "").toUpperCase();
const cleanIconKey = (value?: string) => (value || "").trim().toLowerCase();

const canonicalNetworkAliases: Record<string, string> = {
  arb: "arbitrum",
  arbitrum: "arbitrum",
  arbitrumone: "arbitrum",
  avalanche: "avalanche",
  avalanchec: "avalanche",
  avalanchecchain: "avalanche",
  avax: "avalanche",
  avaxc: "avalanche",
  base: "base",
  bep20: "bsc",
  binancesmartchain: "bsc",
  bitcoin: "btc",
  bnb: "bsc",
  bsc: "bsc",
  btc: "btc",
  eth: "eth",
  ethereum: "eth",
  ethereummainnet: "eth",
  erc20: "eth",
  matic: "polygon",
  op: "optimism",
  optimism: "optimism",
  poly: "polygon",
  polygon: "polygon",
  sol: "solana",
  solana: "solana",
  spl: "solana",
  ton: "ton",
  toncoin: "ton",
  trc20: "tron",
  tron: "tron",
  trx: "tron",
  xdc: "xdc",
  xinfin: "xdc",
};

const networkAliases: Record<string, string[]> = {
  arbitrum: ["arb"],
  arb: ["arbitrum"],
  avalanche: ["avax"],
  avalanchec: ["avaxc"],
  bnb: ["bsc", "bep20"],
  bsc: ["bep20", "bnb"],
  ethereum: ["eth", "erc20"],
  eth: ["erc20"],
  erc20: ["eth", "ethereum"],
  matic: ["poly", "polygon"],
  optimism: ["op"],
  polygon: ["poly", "matic"],
  solana: ["sol", "spl"],
  sol: ["solana", "spl"],
  spl: ["sol", "solana"],
  ton: ["ton"],
  trc20: ["trx", "tron"],
  tron: ["trx", "trc20"],
  trx: ["trc20", "tron"],
};

const networkLabels: Record<string, string> = {
  arbitrum: "Arbitrum",
  avalanche: "Avalanche",
  base: "Base",
  btc: "BTC",
  bsc: "BSC",
  eth: "ETH",
  optimism: "Optimism",
  polygon: "Polygon",
  solana: "Solana",
  ton: "TON",
  tron: "TRON",
  xdc: "XDC",
};

const preferredNetworkOrder = [
  "btc",
  "eth",
  "bsc",
  "tron",
  "solana",
  "ton",
  "arbitrum",
  "optimism",
  "polygon",
  "base",
  "avalanche",
  "xdc",
];

function unique(values: string[]) {
  return Array.from(new Set(values.filter(Boolean)));
}

function canonicalNetworkKey(network?: string) {
  const raw = cleanIconKey(network);
  const compact = raw.replace(/[\s._-]+/g, "");
  return canonicalNetworkAliases[raw] || canonicalNetworkAliases[compact] || raw;
}

function networkKey(network?: string) {
  return canonicalNetworkKey(network || "");
}

function networkLabel(network?: string) {
  const key = networkKey(network);
  return networkLabels[key] || norm(network);
}

function inferIconBases(currency: Currency) {
  const ticker = cleanIconKey(currency.ticker);
  const providerTicker = cleanIconKey(currency.providerTicker);
  const name = cleanIconKey(currency.name);
  const bases = [ticker];

  if (providerTicker) {
    bases.push(providerTicker);
  }

  if (name.includes("tether") || providerTicker === "usdton") {
    bases.push("usdt");
  }

  if (name.includes("usd coin")) {
    bases.push("usdc");
  }

  ["usdt", "usdc", "busd", "dai"].forEach((base) => {
    if (ticker.startsWith(base) || providerTicker.startsWith(base)) {
      bases.push(base);
    }
  });

  return unique(bases);
}

function buildIconSources(currency: Currency) {
  const ticker = cleanIconKey(currency.ticker);
  const providerTicker = cleanIconKey(currency.providerTicker);
  const network = cleanIconKey(currency.network || ticker);
  const provider = cleanIconKey(currency.provider);
  const officialImage = String(currency.image || "").trim();
  const preferProviderImage =
    provider === "xswap" ||
    officialImage.includes("raw.githubusercontent.com/XSwapProtocol/xdc-token-list");
  const networks = unique([network, ...(networkAliases[network] || [])]);
  const bases = inferIconBases(currency);
  const localKeys = unique([
    ...bases.flatMap((base) => networks.map((networkKey) => `${base}${networkKey}`)),
    providerTicker,
    ...bases,
  ]);
  const changellyKeys = unique([providerTicker, ...bases]);
  const localSources = localKeys.map((key) => `/currencies-logo/${key}.svg`);
  const changellySources = changellyKeys.map((key) => `https://changelly.com/icons/${key}.svg`);

  return preferProviderImage
    ? unique([officialImage, ...localSources, ...changellySources])
    : unique([...localSources, officialImage, ...changellySources]);
}

const popularPairs: Record<string, number> = {
  BTC_BTC: 1,
  ETH_ETH: 2,
  USDT_TRX: 3,
  USDT_ETH: 4,
  USDT_BSC: 5,
  SOL_SOL: 6,
  XRP_XRP: 7,
  BNB_BSC: 8,
  DOGE_DOGE: 9,
  TRX_TRX: 10,
  ADA_ADA: 11,
  AVAX_AVAXC: 12,
  DOT_DOT: 13,
  MATIC_MATIC: 14,
  LINK_ETH: 15,
  LTC_LTC: 16,
  BCH_BCH: 17,
  XMR_XMR: 18,
  ETC_ETC: 19,
  XLM_XLM: 20,
  ATOM_ATOM: 21,
  UNI_ETH: 22,
};

export default function CurrencySelect({
  value,
  currencies,
  onChange,
  availableTickers,
  loading = false,
  preserveOrder = false,
}: Props) {
  const [open, setOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [activeNetwork, setActiveNetwork] = useState("all");
  const modalRef = useRef<HTMLDivElement>(null);

  function closeModal() {
    setOpen(false);
    setSearch("");
  }

  useEffect(() => {
    if (!open) return;
    setActiveNetwork("all");
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const close = (e: MouseEvent) => {
      if (modalRef.current && !modalRef.current.contains(e.target as Node)) {
        closeModal();
      }
    };

    document.addEventListener("mousedown", close);
    return () => document.removeEventListener("mousedown", close);
  }, [open]);

  useEffect(() => {
    if (!open) return;

    const esc = (e: KeyboardEvent) => {
      if (e.key === "Escape") closeModal();
    };

    document.addEventListener("keydown", esc);
    return () => document.removeEventListener("keydown", esc);
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const originalOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = originalOverflow;
    };
  }, [open]);

  const availableSet = useMemo(() => {
    if (!availableTickers?.length) return null;
    return new Set(availableTickers.map((ticker) => ticker.toLowerCase()));
  }, [availableTickers]);

  const visibleCurrencies = useMemo(() => {
    const enabledCurrencies = currencies.filter((currency) => currency.enabled !== false);

    if (!availableSet) {
      return enabledCurrencies;
    }

    return enabledCurrencies.filter((currency) => {
      const ticker = currency.ticker.toLowerCase();
      const providerTicker = currency.providerTicker?.toLowerCase() || "";
      const key = `${ticker}:${currency.network.toLowerCase()}`;

      return availableSet.has(ticker) || availableSet.has(providerTicker) || availableSet.has(key);
    });
  }, [currencies, availableSet]);

  const networkOptions = useMemo(() => {
    const counts = new Map<string, number>();

    visibleCurrencies.forEach((currency) => {
      const key = networkKey(currency.network || currency.ticker);
      counts.set(key, (counts.get(key) || 0) + 1);
    });

    const networks = Array.from(counts.entries()).sort(([left], [right]) => {
      const leftRank = preferredNetworkOrder.indexOf(left);
      const rightRank = preferredNetworkOrder.indexOf(right);
      const normalizedLeftRank = leftRank === -1 ? 999 : leftRank;
      const normalizedRightRank = rightRank === -1 ? 999 : rightRank;
      if (normalizedLeftRank !== normalizedRightRank) return normalizedLeftRank - normalizedRightRank;
      return networkLabel(left).localeCompare(networkLabel(right));
    });

    return [
      { key: "all", label: "All networks", count: visibleCurrencies.length },
      ...networks.map(([key, count]) => ({ key, label: networkLabel(key), count })),
    ];
  }, [visibleCurrencies]);

  const networkFilteredCurrencies = useMemo(() => {
    if (activeNetwork === "all") return visibleCurrencies;
    return visibleCurrencies.filter((currency) => networkKey(currency.network || currency.ticker) === activeNetwork);
  }, [activeNetwork, visibleCurrencies]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    if (!q) return networkFilteredCurrencies;

    return networkFilteredCurrencies.filter((currency) => {
      const ticker = currency.ticker?.toLowerCase() || "";
      const name = currency.name?.toLowerCase() || "";
      const network = currency.network?.toLowerCase() || "";
      const label = networkLabel(currency.network).toLowerCase();

      return (
        ticker.includes(q) ||
        name.includes(q) ||
        network.includes(q) ||
        label.includes(q) ||
        `${ticker} ${network}`.includes(q) ||
        `${ticker}-${network}`.includes(q)
      );
    });
  }, [networkFilteredCurrencies, search]);

  const sortedFiltered = useMemo(() => {
    if (preserveOrder) return filtered;

    return [...filtered].sort((a, b) => {
      const keyA = `${norm(a.ticker)}_${norm(a.network)}`;
      const keyB = `${norm(b.ticker)}_${norm(b.network)}`;
      const rankA = popularPairs[keyA] ?? 9999;
      const rankB = popularPairs[keyB] ?? 9999;
      if (rankA !== rankB) return rankA - rankB;

      const tickerSort = norm(a.ticker).localeCompare(norm(b.ticker));
      if (tickerSort !== 0) return tickerSort;

      return networkLabel(a.network).localeCompare(networkLabel(b.network));
    });
  }, [filtered, preserveOrder]);

  const groupedFiltered = useMemo(() => {
    if (activeNetwork !== "all" || search.trim()) {
      return [
        {
          key: activeNetwork,
          label: activeNetwork === "all" ? "Matches" : networkLabel(activeNetwork),
          currencies: sortedFiltered,
        },
      ];
    }

    return networkOptions
      .filter((option) => option.key !== "all")
      .map((option) => ({
        key: option.key,
        label: option.label,
        currencies: sortedFiltered.filter(
          (currency) => networkKey(currency.network || currency.ticker) === option.key
        ),
      }))
      .filter((group) => group.currencies.length > 0);
  }, [activeNetwork, networkOptions, search, sortedFiltered]);

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex h-full min-h-[72px] w-full items-center justify-between gap-3 px-4 text-left transition hover:bg-[#172843] focus:outline-none focus-visible:bg-[#172843]"
      >
        {value ? (
          <div className="flex min-w-0 items-center gap-3">
            <CurrencyIcon currency={value} size="lg" />
            <div className="min-w-0 text-left">
              <div className="flex min-w-0 items-center gap-2">
                <span className="truncate text-[18px] font-semibold text-white">
                  {value.ticker.toUpperCase()}
                </span>
                <NetworkBadge network={value.network} />
              </div>
              <p className="mt-0.5 truncate text-[13px] font-medium text-[#A9B8D6]">
                {value.name}
              </p>
            </div>
          </div>
        ) : (
          <span className="text-[16px] font-medium text-[#8FA6D1]">Select token</span>
        )}

        <ChevronDown
          size={18}
          className={`shrink-0 text-[#8FA6D1] transition ${open ? "rotate-180" : ""}`}
        />
      </button>

      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[#020817]/76 p-3 backdrop-blur-sm sm:p-4"
          role="dialog"
          aria-modal="true"
        >
          <div
            ref={modalRef}
            className="flex max-h-[calc(100vh-24px)] w-full max-w-[900px] flex-col overflow-hidden rounded-[18px] border border-[#22365C] bg-[#0B1730] text-white shadow-[0_26px_90px_rgba(0,0,0,0.42)]"
          >
            <div className="flex items-center justify-between border-b border-[#22365C] px-5 py-5 sm:px-6">
              <div>
                <h2 className="text-[24px] font-extrabold tracking-normal text-white">
                  Select currency
                </h2>
                <p className="mt-1 text-[14px] font-semibold text-[#A9B8D6]">
                  Search and choose a currency
                </p>
              </div>

              <button
                type="button"
                onClick={closeModal}
                className="flex h-10 w-10 shrink-0 items-center justify-center rounded-[10px] border border-[#22365C] bg-[#101D38] text-[#A9B8D6] transition hover:border-[#3B62A8] hover:text-white active:scale-95"
                aria-label="Close currency selector"
              >
                <X size={18} />
              </button>
            </div>

            <div className="grid min-h-0 flex-1 md:grid-cols-[220px_minmax(0,1fr)]">
              <aside className="currency-selector-scroll max-h-[230px] overflow-y-auto border-b border-[#22365C] bg-[#0A142B] px-4 py-5 md:max-h-none md:border-b-0 md:border-r">
                <p className="px-2 text-[12px] font-extrabold uppercase tracking-[0.22em] text-[#7CA4FF]">
                  Networks
                </p>
                <div className="mt-4 grid grid-cols-2 gap-2 md:grid-cols-1">
                  {networkOptions.map((option) => (
                    <NetworkButton
                      key={option.key}
                      active={activeNetwork === option.key}
                      label={option.label}
                      count={option.count}
                      onClick={() => setActiveNetwork(option.key)}
                    />
                  ))}
                </div>
              </aside>

              <section className="flex min-h-0 flex-col">
                <div className="border-b border-[#22365C] px-5 py-5 sm:px-6">
                  <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
                    <p className="text-[14px] font-extrabold text-[#A9B8D6]">
                      {sortedFiltered.length} currencies available
                    </p>

                    {value && (
                      <div className="inline-flex max-w-full items-center gap-3 rounded-full border border-[#22365C] bg-[#101D38] px-3 py-2">
                        <CurrencyIcon currency={value} size="md" />
                        <span className="min-w-0">
                          <span className="block truncate text-[14px] font-extrabold text-white">
                            {value.ticker.toUpperCase()}
                          </span>
                          <span className="block truncate text-[11px] font-bold text-[#8FA6D1]">
                            {networkLabel(value.network)}
                          </span>
                        </span>
                      </div>
                    )}
                  </div>

                  <label className="mt-4 flex h-12 items-center gap-3 rounded-full border border-[#22365C] bg-[#101D38] px-5 text-[#8FA6D1] transition focus-within:border-[#7C5CFF]">
                    <Search size={18} />
                    <input
                      autoFocus
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder="Search ticker"
                      className="min-w-0 flex-1 bg-transparent text-[15px] font-semibold text-white outline-none placeholder:text-[#52678F]"
                    />
                    {search && (
                      <button
                        type="button"
                        onClick={() => setSearch("")}
                        className="rounded-lg px-2 py-1 text-[12px] font-bold text-[#A9B8D6] transition hover:bg-[#172843]"
                      >
                        Clear
                      </button>
                    )}
                  </label>
                </div>

                <div className="currency-selector-scroll min-h-[320px] flex-1 overflow-y-auto px-4 py-3 sm:px-5">
                  {groupedFiltered.map((group) => (
                    <div key={group.key} className="pb-4 last:pb-0">
                      {activeNetwork === "all" && !search.trim() && (
                        <div className="sticky top-0 z-10 mb-2 flex items-center justify-between border-b border-[#22365C] bg-[#0B1730]/95 px-2 py-2 backdrop-blur">
                          <span className="text-[12px] font-extrabold uppercase tracking-[0.2em] text-[#7CA4FF]">
                            {group.label}
                          </span>
                          <span className="rounded-full bg-[#172843] px-2 py-1 text-[11px] font-bold text-[#A9B8D6]">
                            {group.currencies.length}
                          </span>
                        </div>
                      )}

                      <div className="space-y-1">
                        {group.currencies.map((currency, index) => (
                          <CurrencyRow
                            key={`${currency.provider || "provider"}-${currency.ticker}-${currency.network}-${currency.providerTicker || ""}-${index}`}
                            currency={currency}
                            selected={value?.ticker === currency.ticker && value?.network === currency.network}
                            onClick={() => {
                              onChange(currency);
                              closeModal();
                            }}
                          />
                        ))}
                      </div>
                    </div>
                  ))}

                  {loading && !sortedFiltered.length && (
                    <EmptyState
                      icon={<div className="h-9 w-9 animate-spin rounded-full border-4 border-[#22365C] border-t-[#2563EB]" />}
                      title="Loading currencies"
                      text="Fetching available provider assets"
                    />
                  )}

                  {!loading && !sortedFiltered.length && (
                    <EmptyState
                      icon={<Search size={26} />}
                      title="No currencies found"
                      text="Try another ticker, name, or network."
                    />
                  )}
                </div>
              </section>
            </div>
          </div>
        </div>
      )}
    </>
  );
}

function NetworkButton({
  active,
  label,
  count,
  onClick,
}: {
  active: boolean;
  label: string;
  count: number;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex h-10 items-center justify-between gap-3 rounded-[10px] border px-3 text-left text-[13px] font-extrabold transition ${
        active
          ? "border-[#18C8C1] bg-[#10253C] text-white"
          : "border-[#22365C] bg-[#101827] text-[#A9B8D6] hover:border-[#3B62A8] hover:bg-[#111F38] hover:text-white"
      }`}
    >
      <span className="min-w-0 truncate">{label}</span>
      <span className={`rounded-full px-2 py-0.5 text-[10px] ${active ? "bg-white/15 text-[#D7E2FF]" : "bg-[#23324F] text-[#8FA6D1]"}`}>
        {count}
      </span>
    </button>
  );
}

function CurrencyRow({
  currency,
  selected,
  onClick,
}: {
  currency: Currency;
  selected?: boolean;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`flex w-full items-center justify-between gap-4 rounded-[14px] px-4 py-4 text-left transition active:bg-[#172843] ${
        selected ? "bg-[#172843]" : "hover:bg-[#101D38]"
      }`}
    >
      <div className="flex min-w-0 items-center gap-4">
        <CurrencyIcon currency={currency} size="lg" />
        <div className="min-w-0">
          <div className="flex min-w-0 items-center gap-2">
            <span className="truncate text-[20px] font-extrabold text-white">
              {currency.ticker.toUpperCase()}
            </span>
            <NetworkBadge network={currency.network} />
          </div>
          <p className="mt-1 truncate text-[15px] font-bold text-[#8FA6D1]">
            {currency.name} / {networkLabel(currency.network)}
          </p>
        </div>
      </div>

      {selected && (
        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#8B5CF6] text-white">
          <Check size={15} strokeWidth={2.5} />
        </div>
      )}
    </button>
  );
}

function EmptyState({
  icon,
  title,
  text,
}: {
  icon: ReactNode;
  title: string;
  text: string;
}) {
  return (
    <div className="flex min-h-[260px] flex-col items-center justify-center px-6 py-16 text-center text-[#8FA6D1]">
      <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#101D38] text-[#7CA4FF]">
        {icon}
      </div>
      <h3 className="mt-5 text-[20px] font-extrabold text-white">{title}</h3>
      <p className="mt-2 text-[15px] font-semibold text-[#A9B8D6]">{text}</p>
    </div>
  );
}

function CurrencyIcon({
  currency,
  size = "md",
}: {
  currency: Currency;
  size?: "md" | "lg";
}) {
  const [sourceIndex, setSourceIndex] = useState(0);

  const className = size === "lg" ? "h-11 w-11 text-[13px]" : "h-9 w-9 text-[12px]";
  const ticker = cleanIconKey(currency.ticker);
  const network = cleanIconKey(currency.network || ticker);
  const iconSources = useMemo(() => buildIconSources(currency), [currency]);

  useEffect(() => {
    setSourceIndex(0);
  }, [currency.ticker, currency.network, currency.providerTicker, currency.image]);

  const source = iconSources[sourceIndex];

  if (!source) {
    return (
      <div className={`flex shrink-0 items-center justify-center rounded-full bg-[#101D38] font-bold uppercase text-[#7CA4FF] ${className}`}>
        {(ticker || network).slice(0, 2)}
      </div>
    );
  }

  return (
    <img
      src={source}
      alt={`${ticker}-${network}`}
      onError={() => setSourceIndex((index) => index + 1)}
      className={`shrink-0 rounded-full bg-[#101D38] ${className}`}
    />
  );
}

function NetworkBadge({ network }: { network: string }) {
  return (
    <span className="shrink-0 rounded-full bg-[#2A1D10] px-2 py-[2px] text-[11px] font-bold uppercase tracking-wide text-[#FDBA74]">
      {networkLabel(network)}
    </span>
  );
}
