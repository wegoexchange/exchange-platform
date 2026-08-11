const omnibridge = require("./omnibridge");
const bridgers = require("./bridgers");
const sushi = require("./sushi");
const sideshift = require("./sideshift");
const gmx = require("./gmx");
const auto = require("./autoDefi");
const changellydefi = require("./changellyDefi");
const xswap = require("../contracts/xswapAdapter");

const providers = {
  auto,
  changellydefi,
  omnibridge,
  bridgers,
  sushi,
  sideshift,
  gmx,
  xswap,
};

const aliases = {
  automatic: "auto",
  best: "auto",
  bestpartnerroute: "auto",
  router: "auto",
  changelly: "changellydefi",
  changelly_defi: "changellydefi",
  omni: "omnibridge",
  omni_bridge: "omnibridge",
  bridge: "bridgers",
  sushiswap: "sushi",
  sushi_swap: "sushi",
  sideshiftai: "sideshift",
  side_shift: "sideshift",
  side_shift_ai: "sideshift",
  gmxio: "gmx",
  gmx_io: "gmx",
  xspswap: "xswap",
  xswapv2: "xswap",
  xswap_v2: "xswap",
};
const providerNames = new Set(Object.keys(providers));

const cleanProviderName = (name) =>
  String(name || "auto").trim().toLowerCase().replace(/[^a-z0-9_]/g, "");

const normalizeProviderName = (value) => {
  const candidates = Array.isArray(value) ? value : [value];
  let fallback = "";

  for (const candidate of candidates) {
    const requested = cleanProviderName(candidate);
    const providerName = aliases[requested] || requested;

    if (!fallback && providerName) fallback = providerName;
    if (providerNames.has(providerName)) return providerName;
  }

  return fallback || "auto";
};

const getProviderName = (source = {}) => {
  return normalizeProviderName(source.provider || source.defiProvider);
};

const getProvider = (source = {}) => {
  const providerName = getProviderName(source);
  const provider = providers[providerName];

  if (!provider) {
    throw {
      status: 400,
      message: `Unsupported DeFi provider: ${providerName}`,
    };
  }

  return {
    name: providerName,
    provider,
  };
};

module.exports = {
  getProvider,
  providers,
};
