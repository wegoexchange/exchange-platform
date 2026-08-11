export type EvmBrowserProvider = {
  request?: (...args: unknown[]) => Promise<unknown>;
  selectedAddress?: string;
  isBraveWallet?: boolean;
  isCoinbaseWallet?: boolean;
  isMetaMask?: boolean;
  isPhantom?: boolean;
  isRabby?: boolean;
  providers?: EvmBrowserProvider[];
  [key: string]: unknown;
};

export type AnnouncedEvmProviderDetail = {
  info: {
    uuid?: string;
    name?: string;
    icon?: string;
    rdns?: string;
  };
  provider: EvmBrowserProvider;
};

type EvmProviderWindow = Window & {
  ethereum?: EvmBrowserProvider;
  phantom?: { ethereum?: EvmBrowserProvider };
  coinbaseWalletExtension?: EvmBrowserProvider;
  rabby?: EvmBrowserProvider;
};

const announcedProviders = new Map<string, AnnouncedEvmProviderDetail>();
const selectedProviders = new Map<string, EvmBrowserProvider>();
let eip6963ListenerInstalled = false;

function getProviderWindow() {
  return typeof window === "undefined" ? undefined : (window as EvmProviderWindow);
}

function detailKey(detail: AnnouncedEvmProviderDetail) {
  return detail.info.uuid || detail.info.rdns || detail.info.name || String(announcedProviders.size);
}

function isProviderDetail(value: unknown): value is AnnouncedEvmProviderDetail {
  if (!value || typeof value !== "object") return false;

  const detail = value as AnnouncedEvmProviderDetail;
  return Boolean(detail.info && detail.provider);
}

function installEip6963Listener() {
  if (eip6963ListenerInstalled || typeof window === "undefined") return;

  window.addEventListener("eip6963:announceProvider", (event) => {
    const detail = (event as CustomEvent<unknown>).detail;
    if (!isProviderDetail(detail)) return;
    announcedProviders.set(detailKey(detail), detail);
  });

  eip6963ListenerInstalled = true;
}

export function requestEip6963Providers() {
  if (typeof window === "undefined") return [];

  installEip6963Listener();
  window.dispatchEvent(new Event("eip6963:requestProvider"));

  return [...announcedProviders.values()];
}

export async function waitForEip6963Providers(delayMs = 150) {
  requestEip6963Providers();
  await new Promise((resolve) => window.setTimeout(resolve, delayMs));
  return requestEip6963Providers();
}

export function getInjectedEvmProviders() {
  const win = getProviderWindow();
  if (!win) return [];

  const providers = win.ethereum?.providers;
  if (Array.isArray(providers) && providers.length) return providers;

  return win.ethereum ? [win.ethereum] : [];
}

export function rememberEvmProviderForWallet(walletId: string, provider?: unknown) {
  const normalizedWalletId = walletId.toLowerCase();
  if (!normalizedWalletId || !provider || typeof provider !== "object") return;

  selectedProviders.set(normalizedWalletId, provider as EvmBrowserProvider);
}

function walletInfoIncludes(detail: AnnouncedEvmProviderDetail, keywords: string[]) {
  const text = `${detail.info.name ?? ""} ${detail.info.rdns ?? ""}`.toLowerCase();
  return keywords.some((keyword) => text.includes(keyword));
}

function findAnnouncedProvider(keywords: string[]) {
  return requestEip6963Providers().find((detail) => walletInfoIncludes(detail, keywords))?.provider;
}

function findInjectedProvider(predicate: (provider: EvmBrowserProvider) => boolean) {
  return getInjectedEvmProviders().find(predicate);
}

export function getEvmProviderForWallet(
  walletId = "",
  options: { allowGenericFallback?: boolean } = {}
) {
  const win = getProviderWindow();
  if (!win) return undefined;

  const normalizedWalletId = walletId.toLowerCase();
  const allowGenericFallback = options.allowGenericFallback ?? !normalizedWalletId;
  const selectedProvider = selectedProviders.get(normalizedWalletId);

  if (selectedProvider) return selectedProvider;

  if (normalizedWalletId === "metamask") {
    return (
      findAnnouncedProvider(["metamask"]) ||
      findInjectedProvider((provider) =>
        Boolean(
          provider.isMetaMask &&
            !provider.isBraveWallet &&
            !provider.isCoinbaseWallet &&
            !provider.isPhantom &&
            !provider.isRabby
        )
      )
    );
  }

  if (normalizedWalletId === "phantom") {
    return (
      findAnnouncedProvider(["phantom"]) ||
      win.phantom?.ethereum ||
      findInjectedProvider((provider) => Boolean(provider.isPhantom))
    );
  }

  if (normalizedWalletId === "coinbase") {
    return (
      findAnnouncedProvider(["coinbase"]) ||
      win.coinbaseWalletExtension ||
      findInjectedProvider((provider) => Boolean(provider.isCoinbaseWallet))
    );
  }

  if (normalizedWalletId === "rabby") {
    return (
      findAnnouncedProvider(["rabby"]) ||
      win.rabby ||
      findInjectedProvider((provider) => Boolean(provider.isRabby))
    );
  }

  if (normalizedWalletId === "brave") {
    return (
      findAnnouncedProvider(["brave"]) ||
      findInjectedProvider((provider) => Boolean(provider.isBraveWallet))
    );
  }

  return allowGenericFallback ? win.ethereum : undefined;
}
