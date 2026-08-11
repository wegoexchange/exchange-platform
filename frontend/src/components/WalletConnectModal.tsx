import {
  AlertCircle,
  CheckCircle2,
  X,
} from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { rememberEvmProviderForWallet } from "../utils/walletProviders";

export type WalletChainFamily = "evm" | "solana" | "tron" | "bitcoin";

export type ConnectedSourceWallet = {
  address: string;
  walletId: string;
  walletName: string;
  walletIcon: string;
  chainFamily: WalletChainFamily;
};

type ProviderRequestArgs = {
  method: string;
  params?: unknown[] | Record<string, unknown> | null;
};

type BrowserProvider = {
  request?: (
    args: ProviderRequestArgs | string,
    params?: unknown[] | Record<string, unknown> | null
  ) => Promise<unknown>;
  connect?: (args?: unknown) => Promise<unknown>;
  requestAccounts?: () => Promise<unknown>;
  getAccounts?: () => Promise<unknown>;
  enable?: () => Promise<unknown>;
  publicKey?: { toString: () => string } | string;
  address?: string;
  selectedAddress?: string;
  defaultAddress?: string | { base58?: string; hex?: string };
  isMetaMask?: boolean;
  isCoinbaseWallet?: boolean;
  isBraveWallet?: boolean;
  isPhantom?: boolean;
  isSolflare?: boolean;
  isRabby?: boolean;
  providers?: BrowserProvider[];
  tronWeb?: BrowserProvider;
  [key: string]: unknown;
};

type AnnouncedProviderDetail = {
  info: {
    uuid?: string;
    name?: string;
    icon?: string;
    rdns?: string;
  };
  provider: BrowserProvider;
};

type BitcoinProviderCandidate = BrowserProvider & {
  id?: string;
  name?: string;
  provider?: BrowserProvider;
  getProviderById?: (id: string) => BrowserProvider | undefined;
};

type WalletWindow = Window & {
  ethereum?: BrowserProvider;
  phantom?: { ethereum?: BrowserProvider; solana?: BrowserProvider };
  solana?: BrowserProvider;
  solflare?: BrowserProvider;
  braveSolana?: BrowserProvider;
  coinbaseWalletExtension?: BrowserProvider;
  coinbaseSolana?: BrowserProvider;
  rabby?: BrowserProvider;
  unisat?: BrowserProvider;
  xverse?: {
    BitcoinProvider?: BrowserProvider;
    bitcoin?: BrowserProvider;
  };
  XverseProviders?: {
    BitcoinProvider?: BrowserProvider;
    bitcoin?: BrowserProvider;
  };
  btc_providers?: BitcoinProviderCandidate[];
  webbtc_providers?: BitcoinProviderCandidate[];
  LeatherProvider?: BrowserProvider;
  tron?: BrowserProvider;
  tronLink?: BrowserProvider;
  tronWeb?: BrowserProvider;
};

type WalletDefinition = {
  id: string;
  name: string;
  icon: string;
  chains: WalletChainFamily[];
  evmProvider?: (runtime: WalletRuntime) => BrowserProvider | undefined;
  solanaProvider?: (runtime: WalletRuntime) => BrowserProvider | undefined;
  bitcoinProvider?: (runtime: WalletRuntime) => BrowserProvider | undefined;
  tronProvider?: (runtime: WalletRuntime) => BrowserProvider | undefined;
};

type WalletRuntime = {
  win: WalletWindow;
  eip6963Providers: AnnouncedProviderDetail[];
  tip6963Providers: AnnouncedProviderDetail[];
};

const getWalletWindow = () =>
  typeof window === "undefined" ? undefined : (window as WalletWindow);

const walletIcon = (fileName: string) => `/wallet_icons/${fileName}.png`;

const evmProviders = (win: WalletWindow) => {
  const providers = win.ethereum?.providers;
  if (Array.isArray(providers) && providers.length) return providers;
  return win.ethereum ? [win.ethereum] : [];
};

const findEvmProvider = (
  win: WalletWindow,
  predicate: (provider: BrowserProvider) => boolean
) => evmProviders(win).find(predicate);

const walletInfoIncludes = (detail: AnnouncedProviderDetail, keywords: string[]) => {
  const text = `${detail.info.name ?? ""} ${detail.info.rdns ?? ""}`.toLowerCase();
  return keywords.some((keyword) => text.includes(keyword));
};

const findAnnouncedProvider = (
  providers: AnnouncedProviderDetail[],
  keywords: string[]
) => providers.find((detail) => walletInfoIncludes(detail, keywords))?.provider;

const findBitcoinProvider = (win: WalletWindow, keywords: string[]) => {
  const providers = [
    ...(Array.isArray(win.btc_providers) ? win.btc_providers : []),
    ...(Array.isArray(win.webbtc_providers) ? win.webbtc_providers : []),
  ];

  for (const candidate of providers) {
    const text = `${candidate.name ?? ""} ${candidate.id ?? ""}`.toLowerCase();
    if (!keywords.some((keyword) => text.includes(keyword))) continue;

    if (candidate.provider) return candidate.provider;
    if (candidate.request || candidate.requestAccounts || candidate.getAccounts) return candidate;

    const byId =
      candidate.id && typeof candidate.getProviderById === "function"
        ? candidate.getProviderById(candidate.id)
        : undefined;

    if (byId) return byId;
  }

  return undefined;
};

const wallets: WalletDefinition[] = [
  {
    id: "metamask",
    name: "MetaMask",
    icon: walletIcon("metamask"),
    chains: ["evm"],
    evmProvider: ({ win, eip6963Providers }) =>
      findAnnouncedProvider(eip6963Providers, ["metamask"]) ||
      findEvmProvider(win, (provider) =>
        Boolean(
          provider.isMetaMask &&
            !provider.isBraveWallet &&
            !provider.isCoinbaseWallet &&
            !provider.isPhantom &&
            !provider.isRabby
        )
      ),
  },
  {
    id: "phantom",
    name: "Phantom",
    icon: walletIcon("phantom"),
    chains: ["solana", "evm"],
    evmProvider: ({ win, eip6963Providers }) =>
      findAnnouncedProvider(eip6963Providers, ["phantom"]) ||
      win.phantom?.ethereum ||
      findEvmProvider(win, (provider) => Boolean(provider.isPhantom)),
    solanaProvider: ({ win }) =>
      win.phantom?.solana ||
      (win.solana?.isPhantom ? win.solana : undefined),
  },
  {
    id: "brave",
    name: "Brave",
    icon: walletIcon("brave"),
    chains: ["evm", "solana"],
    evmProvider: ({ win, eip6963Providers }) =>
      findAnnouncedProvider(eip6963Providers, ["brave"]) ||
      findEvmProvider(win, (provider) => Boolean(provider.isBraveWallet)),
    solanaProvider: ({ win }) => win.braveSolana || (win.solana?.isBraveWallet ? win.solana : undefined),
  },
  {
    id: "coinbase",
    name: "Coinbase",
    icon: walletIcon("coinbase"),
    chains: ["evm", "solana"],
    evmProvider: ({ win, eip6963Providers }) =>
      findAnnouncedProvider(eip6963Providers, ["coinbase"]) ||
      win.coinbaseWalletExtension ||
      findEvmProvider(win, (provider) => Boolean(provider.isCoinbaseWallet)),
    solanaProvider: ({ win }) => win.coinbaseSolana,
  },
  {
    id: "solflare",
    name: "Solflare",
    icon: walletIcon("solflare"),
    chains: ["solana"],
    solanaProvider: ({ win }) =>
      win.solflare ||
      (win.solana?.isSolflare ? win.solana : undefined),
  },
  {
    id: "xverse",
    name: "Xverse",
    icon: walletIcon("xverse"),
    chains: ["bitcoin"],
    bitcoinProvider: ({ win }) =>
      findBitcoinProvider(win, ["xverse", "bitcoinprovider"]) ||
      win.xverse?.BitcoinProvider ||
      win.xverse?.bitcoin ||
      win.XverseProviders?.BitcoinProvider ||
      win.XverseProviders?.bitcoin ||
      win.LeatherProvider,
  },
  {
    id: "unisat",
    name: "Unisat",
    icon: walletIcon("unisat"),
    chains: ["bitcoin"],
    bitcoinProvider: ({ win }) => win.unisat,
  },
  {
    id: "tronlink",
    name: "TronLink",
    icon: walletIcon("tronlink"),
    chains: ["tron"],
    tronProvider: ({ win, tip6963Providers }) =>
      findAnnouncedProvider(tip6963Providers, ["tronlink"]) ||
      win.tron ||
      win.tronLink ||
      win.tronWeb,
  },
  {
    id: "rabby",
    name: "Rabby",
    icon: walletIcon("rabby"),
    chains: ["evm"],
    evmProvider: ({ win, eip6963Providers }) =>
      findAnnouncedProvider(eip6963Providers, ["rabby"]) ||
      win.rabby ||
      findEvmProvider(win, (provider) => Boolean(provider.isRabby)),
  },
];

const chainLabels: Record<WalletChainFamily, string> = {
  evm: "EVM",
  solana: "Solana",
  tron: "Tron",
  bitcoin: "Bitcoin",
};

const chainBadgeClass: Record<WalletChainFamily, string> = {
  evm: "border-[#3552A7] bg-[#1C2A62] text-[#93C5FD]",
  solana: "border-[#23694A] bg-[#123B31] text-[#86EFAC]",
  tron: "border-[#7F2A3A] bg-[#431923] text-[#FCA5A5]",
  bitcoin: "border-[#7C4D18] bg-[#3F2A12] text-[#FDBA74]",
};

function chainSupportText(wallet: WalletDefinition) {
  return wallet.chains.map((chain) => chainLabels[chain]).join(", ");
}

const addressFromPublicKey = (value: unknown) => {
  if (!value) return "";
  if (typeof value === "string") return value;
  const toString = (value as { toString?: unknown }).toString;
  if (typeof toString === "function") {
    const text = toString.call(value);
    return text && text !== "[object Object]" ? text : "";
  }
  return "";
};

const extractAddress = (value: unknown): string => {
  if (!value) return "";
  if (typeof value === "string") return value;

  if (Array.isArray(value)) {
    for (const item of value) {
      const address = extractAddress(item);
      if (address) return address;
    }

    return "";
  }

  if (typeof value !== "object") return "";

  const record = value as Record<string, unknown>;
  const direct =
    record.address ||
    record.paymentAddress ||
    record.ordinalsAddress ||
    record.selectedAddress ||
    record.base58 ||
    record.hex ||
    record.publicKey;

  const directAddress = addressFromPublicKey(direct);
  if (directAddress) return directAddress;

  return (
    extractAddress(record.accounts) ||
    extractAddress(record.addresses) ||
    extractAddress(record.result) ||
    extractAddress(record.data) ||
    ""
  );
};

const extractPreferredBitcoinAddress = (value: unknown): string => {
  if (!value) return "";

  if (Array.isArray(value)) {
    const payment = value.find((item) => {
      if (!item || typeof item !== "object") return false;
      const purpose = String((item as Record<string, unknown>).purpose ?? "").toLowerCase();
      return purpose === "payment";
    });

    return extractAddress(payment) || extractAddress(value);
  }

  if (typeof value === "object") {
    const record = value as Record<string, unknown>;
    return (
      extractPreferredBitcoinAddress(record.addresses) ||
      extractPreferredBitcoinAddress(record.result) ||
      extractPreferredBitcoinAddress(record.data) ||
      extractAddress(value)
    );
  }

  return extractAddress(value);
};

const requestWithObject = (
  provider: BrowserProvider,
  method: string,
  params?: unknown[] | Record<string, unknown> | null
) => {
  if (!provider.request) {
    throw new Error("This wallet is not available in your browser.");
  }

  return provider.request(params === undefined ? { method } : { method, params });
};

const requestWithMethod = (
  provider: BrowserProvider,
  method: string,
  params?: unknown[] | Record<string, unknown> | null
) => {
  if (!provider.request) {
    throw new Error("This wallet is not available in your browser.");
  }

  return provider.request(method, params ?? null);
};

const walletErrorMessage = (error: unknown) => {
  if (error instanceof Error) return error.message;
  if (error && typeof error === "object") {
    const record = error as Record<string, unknown>;
    return String(record.message ?? record.error ?? "");
  }
  return String(error ?? "");
};

const walletErrorCode = (error: unknown) => {
  if (!error || typeof error !== "object") return undefined;
  const record = error as Record<string, unknown>;
  return record.code ?? (record.error as Record<string, unknown> | undefined)?.code;
};

const isUserRejectedRequest = (error: unknown) => {
  const code = walletErrorCode(error);
  const message = walletErrorMessage(error).toLowerCase();
  return code === 4001 || message.includes("reject") || message.includes("declin") || message.includes("cancel");
};

const shouldTryNextRequest = (error: unknown) => {
  if (isUserRejectedRequest(error)) return false;

  const code = walletErrorCode(error);
  const message = walletErrorMessage(error).toLowerCase();

  return (
    code === -32601 ||
    code === -32600 ||
    message.includes("unsupported") ||
    message.includes("not supported") ||
    message.includes("does not exist") ||
    message.includes("unknown method") ||
    message.includes("invalid method") ||
    message.includes("not a function")
  );
};

async function optionalWalletRequest(action: () => Promise<unknown>) {
  try {
    return await action();
  } catch (error) {
    if (!shouldTryNextRequest(error)) throw error;
    return undefined;
  }
}

const connectEvm = async (provider?: BrowserProvider) => {
  if (!provider?.request) {
    throw new Error("This wallet is not available in your browser.");
  }

  const accounts = await requestWithObject(provider, "eth_requestAccounts");
  const requestedAddress = extractAddress(accounts);
  if (requestedAddress) return requestedAddress;

  const existingAccounts = await optionalWalletRequest(() =>
    requestWithObject(provider, "eth_accounts")
  );
  const existingAddress = extractAddress(existingAccounts);
  if (existingAddress) return existingAddress;

  throw new Error("No account was returned by the wallet.");
};

const connectSolana = async (provider?: BrowserProvider) => {
  if (!provider) {
    throw new Error("This wallet is not available in your browser.");
  }

  const result =
    typeof provider.connect === "function"
      ? await provider.connect()
      : provider.request
        ? await requestWithObject(provider, "connect")
        : undefined;

  const resultRecord = result as
    | {
        publicKey?: unknown;
        address?: string;
        accounts?: string[];
      }
    | undefined;

  const address =
    addressFromPublicKey(resultRecord?.publicKey) ||
    resultRecord?.address ||
    resultRecord?.accounts?.[0] ||
    addressFromPublicKey(provider.publicKey) ||
    extractAddress(provider);

  if (address) return address;

  throw new Error("No account was returned by the wallet.");
};

const connectBitcoin = async (provider?: BrowserProvider) => {
  if (!provider) {
    throw new Error("This wallet is not available in your browser.");
  }

  if (provider.requestAccounts) {
    const accounts = await provider.requestAccounts();
    const address = extractPreferredBitcoinAddress(accounts);
    if (address) return address;
  }

  if (provider.request) {
    const bitcoinRequests = [
      () =>
        requestWithMethod(provider, "wallet_connect", {
          addresses: ["payment"],
          message: "Connect to WeGoExchange",
        }),
      () =>
        requestWithObject(provider, "wallet_connect", {
          addresses: ["payment"],
          message: "Connect to WeGoExchange",
        }),
      () =>
        requestWithMethod(provider, "getAddresses", {
          purposes: ["payment"],
          message: "Connect to WeGoExchange",
        }),
      () =>
        requestWithObject(provider, "getAddresses", {
          purposes: ["payment"],
          message: "Connect to WeGoExchange",
        }),
      () => requestWithObject(provider, "getAccounts"),
    ];

    for (const request of bitcoinRequests) {
      const result = await optionalWalletRequest(request);
      const address = extractPreferredBitcoinAddress(result);
      if (address) return address;
    }
  }

  if (provider.getAccounts) {
    const accounts = await provider.getAccounts();
    const address = extractPreferredBitcoinAddress(accounts);
    if (address) return address;
  }

  throw new Error("No Bitcoin account was returned by the wallet.");
};

const connectTron = async (provider?: BrowserProvider) => {
  if (!provider) {
    throw new Error("This wallet is not available in your browser.");
  }

  const providers = [provider, provider.tronWeb].filter(Boolean) as BrowserProvider[];

  for (const currentProvider of providers) {
    if (currentProvider.request) {
      const requests = [
        () => requestWithObject(currentProvider, "eth_requestAccounts"),
        () => requestWithObject(currentProvider, "tron_requestAccounts"),
      ];

      for (const request of requests) {
        const result = await optionalWalletRequest(request);
        const address =
          extractAddress(result) ||
          extractAddress(currentProvider.defaultAddress) ||
          extractAddress(currentProvider.tronWeb?.defaultAddress);
        if (address) return address;
      }
    }

    if (currentProvider.enable) {
      const result = await currentProvider.enable();
      const address =
        extractAddress(result) ||
        extractAddress(currentProvider.defaultAddress) ||
        extractAddress(currentProvider.tronWeb?.defaultAddress);
      if (address) return address;
    }

    const address =
      extractAddress(currentProvider.address) ||
      extractAddress(currentProvider.selectedAddress) ||
      extractAddress(currentProvider.defaultAddress) ||
      extractAddress(currentProvider.tronWeb?.defaultAddress);

    if (address) return address;
  }

  throw new Error("No Tron account was returned by the wallet.");
};

async function connectWallet(
  wallet: WalletDefinition,
  chainFamily: WalletChainFamily,
  runtime: WalletRuntime
) {
  if (chainFamily === "evm") {
    return connectEvm(wallet.evmProvider?.(runtime));
  }

  if (chainFamily === "solana") {
    return connectSolana(wallet.solanaProvider?.(runtime));
  }

  if (chainFamily === "bitcoin") {
    return connectBitcoin(wallet.bitcoinProvider?.(runtime));
  }

  if (chainFamily === "tron") {
    return connectTron(wallet.tronProvider?.(runtime));
  }

  throw new Error(`${chainLabels[chainFamily]} wallet connection is not supported yet.`);
}

function walletSupports(wallet: WalletDefinition, chainFamily: WalletChainFamily) {
  return wallet.chains.includes(chainFamily);
}

function walletAvailable(
  wallet: WalletDefinition,
  chainFamily: WalletChainFamily,
  runtime: WalletRuntime | null
) {
  if (!runtime) return false;
  if (chainFamily === "evm") return Boolean(wallet.evmProvider?.(runtime));
  if (chainFamily === "solana") return Boolean(wallet.solanaProvider?.(runtime));
  if (chainFamily === "bitcoin") return Boolean(wallet.bitcoinProvider?.(runtime));
  if (chainFamily === "tron") return Boolean(wallet.tronProvider?.(runtime));
  return false;
}

const normalizeAnnouncedProvider = (value: unknown): AnnouncedProviderDetail | null => {
  if (!value || typeof value !== "object") return null;

  const record = value as Record<string, unknown>;
  const info = record.info;
  const provider = record.provider;

  if (!provider || typeof provider !== "object") return null;

  return {
    info: info && typeof info === "object" ? (info as AnnouncedProviderDetail["info"]) : {},
    provider: provider as BrowserProvider,
  };
};

const upsertAnnouncedProvider = (
  providers: AnnouncedProviderDetail[],
  detail: AnnouncedProviderDetail
) => {
  const key =
    detail.info.uuid ||
    detail.info.rdns ||
    detail.info.name ||
    String(providers.length);

  if (providers.some((provider) => (provider.info.uuid || provider.info.rdns || provider.info.name) === key)) {
    return providers;
  }

  return [...providers, detail];
};

function useProviderAnnouncements(open: boolean) {
  const [eip6963Providers, setEip6963Providers] = useState<AnnouncedProviderDetail[]>([]);
  const [tip6963Providers, setTip6963Providers] = useState<AnnouncedProviderDetail[]>([]);

  useEffect(() => {
    const win = getWalletWindow();
    if (!open || !win) return;

    const handleEip6963 = (event: Event) => {
      const detail = normalizeAnnouncedProvider((event as CustomEvent).detail);
      if (detail) {
        setEip6963Providers((previous) => upsertAnnouncedProvider(previous, detail));
      }
    };

    const handleTip6963 = (event: Event) => {
      const detail = normalizeAnnouncedProvider((event as CustomEvent).detail);
      if (detail) {
        setTip6963Providers((previous) => upsertAnnouncedProvider(previous, detail));
      }
    };

    win.addEventListener("eip6963:announceProvider", handleEip6963);
    win.addEventListener("TIP6963:announceProvider", handleTip6963);
    win.addEventListener("tip6963:announceProvider", handleTip6963);

    win.dispatchEvent(new Event("eip6963:requestProvider"));
    win.dispatchEvent(new Event("TIP6963:requestProvider"));
    win.dispatchEvent(new Event("tip6963:requestProvider"));

    const redispatch = win.setTimeout(() => {
      win.dispatchEvent(new Event("eip6963:requestProvider"));
      win.dispatchEvent(new Event("TIP6963:requestProvider"));
      win.dispatchEvent(new Event("tip6963:requestProvider"));
    }, 300);

    return () => {
      win.clearTimeout(redispatch);
      win.removeEventListener("eip6963:announceProvider", handleEip6963);
      win.removeEventListener("TIP6963:announceProvider", handleTip6963);
      win.removeEventListener("tip6963:announceProvider", handleTip6963);
    };
  }, [open]);

  return { eip6963Providers, tip6963Providers };
}

type WalletConnectModalProps = {
  open: boolean;
  chainFamily: WalletChainFamily;
  sourceLabel: string;
  onClose: () => void;
  onConnect: (wallet: ConnectedSourceWallet) => void;
};

export default function WalletConnectModal({
  open,
  chainFamily,
  sourceLabel,
  onClose,
  onConnect,
}: WalletConnectModalProps) {
  const [search, setSearch] = useState("");
  const [chainFilter, setChainFilter] = useState<"all" | WalletChainFamily>("all");
  const [connectingWalletId, setConnectingWalletId] = useState("");
  const [error, setError] = useState("");
  const { eip6963Providers, tip6963Providers } = useProviderAnnouncements(open);

  const runtime = useMemo<WalletRuntime | null>(() => {
    const win = getWalletWindow();
    if (!win) return null;
    return { win, eip6963Providers, tip6963Providers };
  }, [eip6963Providers, tip6963Providers]);

  useEffect(() => {
    if (!open) return;
    setChainFilter(chainFamily);
    setSearch("");
    setError("");
  }, [chainFamily, open]);

  const visibleWallets = useMemo(() => {
    const query = search.trim().toLowerCase();

    return wallets
      .filter((wallet) => {
        const searchableText = `${wallet.name} ${chainSupportText(wallet)}`.toLowerCase();
        const matchesSearch = !query || searchableText.includes(query);
        const matchesChain = chainFilter === "all" || wallet.chains.includes(chainFilter);
        return matchesSearch && matchesChain;
      })
      .sort((left, right) => {
        const leftSupportsCurrent = walletSupports(left, chainFamily) ? 1 : 0;
        const rightSupportsCurrent = walletSupports(right, chainFamily) ? 1 : 0;
        if (leftSupportsCurrent !== rightSupportsCurrent) return rightSupportsCurrent - leftSupportsCurrent;

        const leftAvailable = walletAvailable(left, chainFamily, runtime) ? 1 : 0;
        const rightAvailable = walletAvailable(right, chainFamily, runtime) ? 1 : 0;
        if (leftAvailable !== rightAvailable) return rightAvailable - leftAvailable;

        return left.name.localeCompare(right.name);
      });
  }, [chainFamily, chainFilter, runtime, search]);

  if (!open) return null;

  async function handleConnect(wallet: WalletDefinition) {
    setError("");

    if (!walletSupports(wallet, chainFamily)) {
      setError(`${wallet.name} cannot provide a ${chainLabels[chainFamily]} sender address.`);
      return;
    }

    try {
      setConnectingWalletId(wallet.id);
      if (!runtime) {
        throw new Error("Wallet connection is only available in a browser.");
      }

      const selectedEvmProvider = chainFamily === "evm" ? wallet.evmProvider?.(runtime) : undefined;
      const address = await connectWallet(wallet, chainFamily, runtime);
      if (chainFamily === "evm") {
        rememberEvmProviderForWallet(wallet.id, selectedEvmProvider);
      }

      onConnect({
        address,
        walletId: wallet.id,
        walletName: wallet.name,
        walletIcon: wallet.icon,
        chainFamily,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not connect wallet.");
    } finally {
      setConnectingWalletId("");
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#020817]/82 px-4 py-6 backdrop-blur-[3px]">
      <button
        type="button"
        className="absolute inset-0 cursor-default"
        aria-label="Close wallet connector"
        onClick={onClose}
      />

      <aside className="relative flex max-h-[min(620px,calc(100vh-32px))] w-full max-w-[770px] overflow-hidden rounded-[14px] border border-[#1F2A44] bg-[#080E1F] text-white shadow-[0_30px_90px_rgba(2,6,23,0.58)]">
        <div className="hidden w-[280px] shrink-0 flex-col border-r border-[#1F2A44] bg-[#0B1228] px-10 py-10 md:flex">
          <img
            src="/images/logo-transparent.png"
            alt=""
            className="h-12 w-[170px] object-contain object-left"
          />

          <div className="mt-16">
            <h2 className="text-[18px] font-extrabold tracking-normal text-white">
              Connect your wallet
            </h2>
            <p className="mt-4 max-w-[230px] text-[15px] font-semibold leading-6 text-white">
              Connecting your wallet is like “logging in” to Web3. Select your
              wallet from the options to get started.
            </p>
          </div>

          <div className="mt-7 flex flex-wrap gap-2">
            <span className={`rounded-full border px-3 py-1 text-[12px] font-extrabold ${chainBadgeClass[chainFamily]}`}>
              {chainLabels[chainFamily]}
            </span>
            <span className="rounded-full border border-[#273552] bg-[#101932] px-3 py-1 text-[12px] font-bold text-[#A8B3CF]">
              {sourceLabel}
            </span>
          </div>

          <div className="mt-auto">
            <a
              href="https://ethereum.org/en/wallets/find-wallet/#main-content"
              target="_blank"
              rel="noreferrer"
              className="inline-flex text-[14px] font-bold text-[#8B5CF6] transition hover:text-[#A78BFA] focus:outline-none focus-visible:rounded-md focus-visible:ring-2 focus-visible:ring-[#8B5CF6]"
            >
              I don't have a wallet
            </a>
            <div className="mt-24 h-1.5 rounded-full bg-[#202C49]">
              <div className="h-full w-1/3 rounded-full bg-[#8B5CF6]" />
            </div>
            <p className="mt-7 text-[12px] font-extrabold uppercase tracking-normal text-white">
              powered by WeGoExchange
            </p>
          </div>
        </div>

        <div className="flex min-w-0 flex-1 flex-col">
          <div className="flex items-center justify-between border-b border-[#1F2A44] px-5 py-4 sm:px-6">
            <div>
              <h3 className="text-[18px] font-extrabold text-white">
                Available Wallets ({visibleWallets.length})
              </h3>
              <p className="mt-1 text-[12px] font-semibold text-[#7E8AA8] md:hidden">
                {chainLabels[chainFamily]} wallet for {sourceLabel}
              </p>
            </div>

            <button
              type="button"
              onClick={onClose}
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-[#172033] text-[#7E8AA8] transition hover:bg-[#222D48] hover:text-white active:scale-95"
              aria-label="Close wallet connector"
            >
              <X size={22} />
            </button>
          </div>

          <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
            <div className="grid gap-3 sm:grid-cols-2">
              {visibleWallets.map((wallet) => {
                const available = walletAvailable(wallet, chainFamily, runtime);
                const connecting = connectingWalletId === wallet.id;
                const disabled = connectingWalletId !== "" && !connecting;

                return (
                  <button
                    key={wallet.id}
                    type="button"
                    onClick={() => void handleConnect(wallet)}
                    disabled={disabled}
                    className="group flex min-h-[82px] w-full items-center gap-4 rounded-[10px] border border-[#25324E] bg-[#0F172D] p-4 text-left transition hover:-translate-y-0.5 hover:border-[#8B5CF6] hover:bg-[#121B34] active:scale-[0.99] disabled:cursor-wait disabled:opacity-70"
                  >
                    <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-[12px] border border-[#25324E] bg-[#151E35]">
                      <img
                        src={wallet.icon}
                        alt=""
                        className="h-8 w-8 object-contain"
                        loading="lazy"
                      />
                    </span>

                    <span className="min-w-0 flex-1">
                      <span className="flex items-center justify-between gap-3">
                        <span className="truncate text-[17px] font-extrabold text-white">
                          {wallet.name}
                        </span>

                        {connecting ? (
                          <span className="h-4 w-4 shrink-0 animate-spin rounded-full border-2 border-[#33405F] border-t-[#8B5CF6]" />
                        ) : available ? (
                          <span className="flex shrink-0 items-center gap-1 text-[12px] font-bold text-[#86EFAC]">
                            <CheckCircle2 size={14} />
                            Ready
                          </span>
                        ) : null}
                      </span>
                    </span>
                  </button>
                );
              })}
            </div>

            <div className="mt-3">
              {error ? (
                <div className="flex items-start gap-2 rounded-[10px] border border-[#7F2A3A] bg-[#431923] px-4 py-3 text-[13px] font-semibold text-[#FCA5A5]">
                  <AlertCircle size={16} className="mt-[1px] shrink-0" />
                  <span>{error}</span>
                </div>
              ) : (
                <div className="rounded-[10px] border border-[#7A560D] bg-[#FFE8AC] px-4 py-3 text-[13px] font-semibold text-[#4A3510]">
                  <div className="flex items-center justify-between gap-3">
                    <span>Why don't I see my wallet?</span>
                    <AlertCircle size={15} className="shrink-0 text-[#7A560D]" />
                  </div>
                  <span className="mt-1 block text-[#8B5CF6]">
                    Check installation and browser extension permissions.
                  </span>
                </div>
              )}
            </div>

            {!visibleWallets.length && (
              <div className="mt-3 flex min-h-[180px] flex-col items-center justify-center rounded-[12px] border border-dashed border-[#33405F] bg-[#0F172D] px-6 text-center">
                <AlertCircle size={24} className="text-[#7E8AA8]" />
                <p className="mt-4 text-[15px] font-bold text-white">No wallets found</p>
                <p className="mt-1 text-[13px] font-medium text-[#7E8AA8]">
                  Install a wallet that supports {chainLabels[chainFamily]}.
                </p>
              </div>
            )}
          </div>
        </div>
      </aside>
    </div>
  );
}
