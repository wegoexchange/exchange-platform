const axios = require("axios");

const defaultRpcUrls = [
  process.env.SOLANA_RPC_URL,
  ...(process.env.SOLANA_RPC_URLS || "").split(","),
  "https://api.mainnet-beta.solana.com",
]
  .map((url) => String(url || "").trim())
  .filter(Boolean);

const rpcUrls = Array.from(new Set(defaultRpcUrls));

const safeRpcLabel = (url) => {
  try {
    return new URL(url).host;
  } catch {
    return "configured Solana RPC";
  }
};

const requestLatestBlockhash = async (url) => {
  const response = await axios.post(
    url,
    {
      jsonrpc: "2.0",
      id: Date.now(),
      method: "getLatestBlockhash",
      params: [{ commitment: "confirmed" }],
    },
    {
      headers: { "Content-Type": "application/json" },
      timeout: Number(process.env.SOLANA_RPC_TIMEOUT_MS || 12000),
    }
  );

  const body = response.data;

  if (body?.error) {
    throw new Error(body.error.message || "Solana RPC returned an error.");
  }

  const value = body?.result?.value;

  if (!value?.blockhash) {
    throw new Error("Solana RPC did not return a blockhash.");
  }

  return {
    blockhash: value.blockhash,
    lastValidBlockHeight: value.lastValidBlockHeight,
  };
};

const getLatestBlockhash = async () => {
  const errors = [];

  for (const url of rpcUrls) {
    try {
      return await requestLatestBlockhash(url);
    } catch (err) {
      const status = err?.response?.status ? `${err.response.status} ` : "";
      errors.push(`${safeRpcLabel(url)}: ${status}${err.message || "request failed"}`);
    }
  }

  throw {
    status: 503,
    message: `Could not fetch a Solana blockhash. ${errors.join("; ")}`,
  };
};

module.exports = {
  getLatestBlockhash,
};
