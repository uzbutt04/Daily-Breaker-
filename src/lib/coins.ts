// Curated coin list for the watchlist, ticker tape and quick search.
// `sym` is the futures symbol on Binance USDⓈ-M. Search can also find any other perpetual the exchange lists.

export interface Coin {
  sym: string; // e.g. ETHUSDT
  base: string; // e.g. ETH
  name: string;
  tags: string; // "top", "meme"
  bybit?: string; // when Bybit uses another symbol
}

const c = (base: string, name: string, tags = "", sym?: string, bybit?: string): Coin => ({
  sym: sym ?? `${base}USDT`,
  base,
  name,
  tags,
  bybit,
});

export const COINS: Coin[] = [
  c("BTC", "Bitcoin", "top"),
  c("ETH", "Ethereum", "top"),
  c("SOL", "Solana", "top"),
  c("BNB", "BNB", "top"),
  c("XRP", "XRP", "top"),
  c("DOGE", "Dogecoin", "top meme"),
  c("ADA", "Cardano", "top"),
  c("AVAX", "Avalanche", "top"),
  c("LINK", "Chainlink", "top"),
  c("TON", "Toncoin", "top"),
  c("TRX", "TRON"),
  c("DOT", "Polkadot"),
  c("POL", "Polygon"),
  c("SHIB", "Shiba Inu", "meme", "1000SHIBUSDT", "SHIB1000USDT"),
  c("LTC", "Litecoin"),
  c("BCH", "Bitcoin Cash"),
  c("NEAR", "NEAR"),
  c("UNI", "Uniswap"),
  c("APT", "Aptos"),
  c("ARB", "Arbitrum"),
  c("OP", "Optimism"),
  c("SUI", "Sui"),
  c("PEPE", "Pepe", "meme", "1000PEPEUSDT"),
  c("INJ", "Injective"),
  c("ATOM", "Cosmos"),
  c("FIL", "Filecoin"),
  c("ETC", "Ethereum Classic"),
  c("HBAR", "Hedera"),
  c("XLM", "Stellar"),
  c("ICP", "Internet Computer"),
  c("RENDER", "Render"),
  c("TIA", "Celestia"),
  c("SEI", "Sei"),
  c("WIF", "dogwifhat", "meme"),
  c("FET", "Fetch.ai"),
  c("AAVE", "Aave"),
  c("IMX", "Immutable"),
  c("STX", "Stacks"),
  c("JUP", "Jupiter"),
  c("ENA", "Ethena"),
];

export const coinBySym = (sym: string): Coin => COINS.find((x) => x.sym === sym) ?? { sym, base: sym.replace(/USDT$/, ""), name: sym.replace(/USDT$/, ""), tags: "" };

/** Coins the server scans for Daily Break signals. Owner can change this list with the SCAN_COINS env variable. */
export const DEFAULT_SCAN = ["BTCUSDT", "ETHUSDT", "SOLUSDT", "BNBUSDT", "XRPUSDT", "DOGEUSDT", "ADAUSDT", "AVAXUSDT", "LINKUSDT", "SUIUSDT", "LTCUSDT", "DOTUSDT"];

export const hue = (s: string) => {
  let h = 0;
  for (const ch of s) h = (h * 31 + ch.charCodeAt(0)) % 360;
  return h;
};
