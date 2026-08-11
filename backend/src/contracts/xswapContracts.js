const XDC_CHAIN_ID = Number(process.env.XSWAP_XDC_CHAIN_ID || 50);

const XSWAP_CONTRACTS = {
  xdc: {
    chainId: XDC_CHAIN_ID,
    rpcUrl: process.env.XSWAP_XDC_RPC_URL || "https://erpc.xinfin.network",
    wrappedNative: process.env.XSWAP_WXDC || "0x951857744785E80e2De051c32EE7b25f9c458C42",
    v2: {
      factory: process.env.XSWAP_V2_FACTORY || "0x347D14b13a68457186b2450bb2a6c2Fd7B38352f",
      router: process.env.XSWAP_V2_ROUTER || "0xf9c5E4f6E627201aB2d6FB6391239738Cf4bDcf9",
    },
    v3: {
      universalRouter:
        process.env.XSWAP_V3_UNIVERSAL_ROUTER || "0xe1bcb1c502a545ee85a1881b95cdd46d394d2b2e",
      swapRouter02:
        process.env.XSWAP_V3_SWAP_ROUTER_02 || "0x3b9edecc4286ba33ea6e27119c2a4db99829839d",
      v3SwapRouter:
        process.env.XSWAP_V3_SWAP_ROUTER || "0xecf4ea7907e779b8a7d0f90CB95Fe06F43b610FB",
    },
  },
  apothem: {
    chainId: Number(process.env.XSWAP_APOTHEM_CHAIN_ID || 51),
    rpcUrl: process.env.XSWAP_APOTHEM_RPC_URL || "",
    wrappedNative: process.env.XSWAP_APOTHEM_WXDC || "0x2a5c77b016Df1b3b0AE4E79a68F8adF64Ee741ba",
    v2: {
      factory: process.env.XSWAP_APOTHEM_V2_FACTORY || "0xCae66ac135d6489BDF5619Ae8F8f1e724765eb8f",
      router: process.env.XSWAP_APOTHEM_V2_ROUTER || "0x3F11A24EB45d3c3737365b97A996949dA6c2EdDf",
    },
  },
};

const XSWAP_V2_ROUTER_ABI = [
  "function getAmountsOut(uint amountIn, address[] calldata path) external view returns (uint[] memory amounts)",
  "function swapExactTokensForTokens(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
  "function swapExactETHForTokens(uint amountOutMin, address[] calldata path, address to, uint deadline) external payable returns (uint[] memory amounts)",
  "function swapExactTokensForETH(uint amountIn, uint amountOutMin, address[] calldata path, address to, uint deadline) external returns (uint[] memory amounts)",
];

const XSWAP_V2_FACTORY_ABI = [
  "function getPair(address tokenA, address tokenB) external view returns (address pair)",
];

const XSWAP_V2_PAIR_ABI = [
  "function getReserves() external view returns (uint112 reserve0, uint112 reserve1, uint32 blockTimestampLast)",
  "function token0() external view returns (address)",
  "function token1() external view returns (address)",
];

module.exports = {
  XSWAP_CONTRACTS,
  XSWAP_V2_FACTORY_ABI,
  XSWAP_V2_PAIR_ABI,
  XSWAP_V2_ROUTER_ABI,
};
