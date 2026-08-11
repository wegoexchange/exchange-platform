import { useCallback, useEffect, useState } from "react";

type EthereumProvider = {
  request: (args: { method: string; params?: unknown[] }) => Promise<unknown>;
  on?: (event: string, handler: (...args: unknown[]) => void) => void;
  removeListener?: (event: string, handler: (...args: unknown[]) => void) => void;
};

declare global {
  interface Window {
    ethereum?: EthereumProvider;
  }
}

export function useWallet() {
  const [addresses, setAddresses] = useState<string[]>([]);
  const [networks, setNetworks] = useState<string[]>([]);
  const [connecting, setConnecting] = useState(false);

  const provider = typeof window !== "undefined" ? window.ethereum : undefined;

  const refreshAccounts = useCallback(async () => {
    if (!provider) return;

    const accounts = await provider.request({ method: "eth_accounts" });
    setAddresses(Array.isArray(accounts) ? accounts.map(String) : []);
  }, [provider]);

  const refreshChain = useCallback(async () => {
    if (!provider) return;

    const chainId = await provider.request({ method: "eth_chainId" });
    setNetworks(typeof chainId === "string" ? [chainId] : []);
  }, [provider]);

  const connect = useCallback(async () => {
    if (!provider) {
      throw new Error("No browser wallet was found.");
    }

    setConnecting(true);
    try {
      const accounts = await provider.request({ method: "eth_requestAccounts" });
      setAddresses(Array.isArray(accounts) ? accounts.map(String) : []);
      await refreshChain();
    } finally {
      setConnecting(false);
    }
  }, [provider, refreshChain]);

  const disconnect = useCallback(() => {
    setAddresses([]);
    setNetworks([]);
  }, []);

  useEffect(() => {
    void refreshAccounts();
    void refreshChain();
  }, [refreshAccounts, refreshChain]);

  useEffect(() => {
    if (!provider?.on) return;

    const handleAccountsChanged = (...args: unknown[]) => {
      const accounts = args[0];
      setAddresses(Array.isArray(accounts) ? accounts.map(String) : []);
    };
    const handleChainChanged = (...args: unknown[]) => {
      const chainId = args[0];
      setNetworks(typeof chainId === "string" ? [chainId] : []);
    };

    provider.on("accountsChanged", handleAccountsChanged);
    provider.on("chainChanged", handleChainChanged);

    return () => {
      provider.removeListener?.("accountsChanged", handleAccountsChanged);
      provider.removeListener?.("chainChanged", handleChainChanged);
    };
  }, [provider]);

  return {
    addresses,
    connecting,
    connect,
    connectedWallet: addresses[0] ? { address: addresses[0] } : null,
    disconnect,
    networks,
  };
}
