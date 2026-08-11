import axios from "axios";
import type { ApiPayload, DefiProvider, EstimateRequest, RangeRequest, SwapPayload } from "../types";

export const api = axios.create({
  baseURL: import.meta.env.VITE_API_BASE_URL || "/api",
  timeout: 45000,
});

api.interceptors.response.use(
  (response) => response,
  (error) => {
    const message =
      error?.response?.data?.message ||
      error?.response?.data?.error ||
      error?.message ||
      "Something went wrong";

    return Promise.reject(new Error(message));
  }
);

const normalizeDefiProviderParam = (provider: unknown): DefiProvider => {
  const candidates = Array.isArray(provider) ? provider : [provider];

  for (const candidate of candidates) {
    const value = String(candidate || "auto")
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_]/g, "");

    if (["automatic", "auto", "best", "bestpartnerroute", "router"].includes(value)) {
      return "auto";
    }

    if (["changelly", "changellydefi", "changelly_defi"].includes(value)) {
      return "changellydefi";
    }

    if (["omni", "omnibridge", "omni_bridge"].includes(value)) {
      return "omnibridge";
    }

    if (["bridge", "bridger", "bridgers"].includes(value)) {
      return "bridgers";
    }

    if (["sushi", "sushiswap", "sushi_swap"].includes(value)) {
      return "sushi";
    }

    if (["sideshift", "sideshiftai", "side_shift", "side_shift_ai"].includes(value)) {
      return "sideshift";
    }

    if (["gmx", "gmxio", "gmx_io"].includes(value)) {
      return "gmx";
    }

    if (["xswap", "xspswap", "xswapv2", "xswap_v2"].includes(value)) {
      return "xswap";
    }
  }

  return "auto";
};

const withCanonicalDefiProviders = (payload: ApiPayload = {}) => {
  const next: ApiPayload = { ...payload };

  for (const key of ["provider", "routeProvider", "routedProvider"]) {
    if (key in next) {
      next[key] = normalizeDefiProviderParam(next[key]);
    }
  }

  return next;
};

export const logUserAgent = async (payload: ApiPayload) => {
  const res = await api.post('/log-user-agent', payload);
  return res.data;
}

export const getCurrencies = async () => {
  const res = await api.get("/currencies");
  return res.data.data;
};

export const getDefiCurrencies = async (provider: DefiProvider = "auto") => {
  const res = await api.get("/defi/tokens", {
    params: { provider: normalizeDefiProviderParam(provider) },
  });
  return res.data.data;
};

export const getPairs = async (fixed: boolean) => {
  const res = await api.get("/pairs", {
    params: {
      fixed,
    },
  });

  return res.data.data;
};

export const getEstimate = async (payload: EstimateRequest) => {
  const res = await api.post("/estimate", payload);
  
  return res.data.data;
};

export const getDefiPairs = async (provider: DefiProvider = "auto") => {
  const res = await api.get("/defi/pairs", {
    params: { provider: normalizeDefiProviderParam(provider) },
  });
  return res.data.data;
};

export const getDefiHealth = async (provider: DefiProvider = "auto") => {
  const res = await api.get("/defi/health", {
    params: { provider: normalizeDefiProviderParam(provider) },
  });
  return res.data.data;
};

export const getDefiNetworks = async (provider: DefiProvider = "auto") => {
  const res = await api.get("/defi/networks", {
    params: { provider: normalizeDefiProviderParam(provider) },
  });
  return res.data.data;
};

export const getRanges = async (payload: RangeRequest) => {
  const res = await api.post("/ranges", payload);
  return res.data.data;
};

export const getDefiRanges = async (payload: RangeRequest) => {
  const res = await api.post(
    "/defi/ranges",
    withCanonicalDefiProviders(payload as unknown as ApiPayload)
  );
  return res.data.data;
};

export const checkExchange = async (payload: ApiPayload) => {
  const res = await api.post("/exchange/check", payload);
  return res.data.data;
};

export const createExchange = async (payload: ApiPayload) => {
  const res = await api.post("/exchange", payload);
  return res.data.data;
};

export const getExchange = async (id: string) => {
  const res = await api.get(`/exchange/${id}`);
  return res.data.data;
};

export const confirmExchange = async (payload: SwapPayload | ApiPayload) => {
  const res = await api.put("/exchange/confirm", payload);
  return res.data.data;
};

export const getDefiTokens = async (params: ApiPayload = {}) => {
  const res = await api.get("/defi/tokens", {
    params: withCanonicalDefiProviders(params),
  });
  return res.data.data;
};

export const getDefiQuote = async (payload: ApiPayload) => {
  const res = await api.post("/defi/quote", withCanonicalDefiProviders(payload));
  return res.data.data;
};

export const createDefiSwap = async (payload: ApiPayload) => {
  const res = await api.post("/defi/swap", withCanonicalDefiProviders(payload));
  return res.data.data;
};

export const getDefiIntent = async (
  id: string,
  provider: DefiProvider = "auto",
  params: ApiPayload = {}
) => {
  const res = await api.get(`/defi/intent/${id}`, {
    params: {
      ...withCanonicalDefiProviders(params),
      provider: normalizeDefiProviderParam(provider),
      _: Date.now(),
    },
    headers: { "Cache-Control": "no-cache" },
  });
  return res.data.data;
};

export const getDefiSwaps = async (params: ApiPayload = {}) => {
  const res = await api.get("/defi/swaps", {
    params: withCanonicalDefiProviders(params),
    headers: { "Cache-Control": "no-cache" },
  });
  return res.data.data;
};

export const addDefiApproval = async (payload: ApiPayload) => {
  const res = await api.post("/defi/approval", withCanonicalDefiProviders(payload));
  return res.data.data;
};

export const getSolanaLatestBlockhash = async () => {
  const res = await api.get("/solana/latest-blockhash", {
    headers: { "Cache-Control": "no-cache" },
  });
  return res.data.data;
};

export const adminLogin = async (password: string) => {
  const res = await api.post("/admin/login", { password });
  return res.data.data;
};

export const adminLogout = async (token: string) => {
  const res = await api.post(
    "/admin/logout",
    {},
    { headers: { Authorization: `Bearer ${token}` } }
  );
  return res.data;
};

export const getAdminLogs = async (
  token: string,
  params: { type?: string; source?: string; q?: string; limit?: number } = {}
) => {
  const res = await api.get("/admin/logs", {
    params,
    headers: {
      Authorization: `Bearer ${token}`,
      "Cache-Control": "no-cache",
    },
  });
  return res.data.data;
};

export type SupportMessagePayload = { name: string; email: string; topic: string; message: string };

export const createSupportMessage = async (payload: SupportMessagePayload) => {
  const res = await api.post("/support/messages", payload);
  return res.data.data;
};

export const getAdminSupportMessages = async (token: string) => {
  const res = await api.get("/admin/support/messages", {
    headers: { Authorization: `Bearer ${token}`, "Cache-Control": "no-cache" },
  });
  return res.data.data;
};

export const updateAdminSupportMessage = async (
  token: string,
  id: string,
  payload: { status?: string; adminNote?: string }
) => {
  const res = await api.patch(`/admin/support/messages/${id}`, payload, {
    headers: { Authorization: `Bearer ${token}` },
  });
  return res.data.data;
};

export const deleteAdminSupportMessage = async (token: string, id: string) => {
  await api.delete(`/admin/support/messages/${id}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
};
