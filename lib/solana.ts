const SOL_MINT = "So11111111111111111111111111111111111111112";
const COINGECKO_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";
const JUPITER_URL = `https://api.jup.ag/price/v3?ids=${SOL_MINT}`;
const COINBASE_URL = "https://api.coinbase.com/v2/prices/SOL-USD/spot";

const CACHE_TTL_MS = 30_000; // 30 segundos
const MAX_STALE_MS = 5 * 60_000; // 5 minutos
const REQUEST_TIMEOUT_MS = 5_000;

let cachedQuote: { price: number; updatedAt: number } | null = null;

async function fetchJsonWithTimeout(url: string) {
  const res = await fetch(url, {
    cache: "no-store",
    signal: AbortSignal.timeout(REQUEST_TIMEOUT_MS),
    headers: { Accept: "application/json" },
  });
  if (!res.ok) {
    throw new Error(`HTTP ${res.status} from ${url}`);
  }
  return res.json();
}

async function fetchFromCoinGecko(): Promise<number | null> {
  const data = await fetchJsonWithTimeout(COINGECKO_URL);
  const price = Number(data?.solana?.usd);
  return Number.isFinite(price) && price > 0 ? price : null;
}

async function fetchFromJupiter(): Promise<number | null> {
  const data = await fetchJsonWithTimeout(JUPITER_URL);
  const price = Number(data?.[SOL_MINT]?.usdPrice);
  return Number.isFinite(price) && price > 0 ? price : null;
}

async function fetchFromCoinbase(): Promise<number | null> {
  const data = await fetchJsonWithTimeout(COINBASE_URL);
  const price = Number(data?.data?.amount);
  return Number.isFinite(price) && price > 0 ? price : null;
}

async function getLiveSolPriceUsd(): Promise<number> {
  const now = Date.now();

  if (cachedQuote && now - cachedQuote.updatedAt < CACHE_TTL_MS) {
    return cachedQuote.price;
  }

  const providers = [
    { name: "Jupiter", fn: fetchFromJupiter },
    { name: "Coinbase", fn: fetchFromCoinbase },
    { name: "CoinGecko", fn: fetchFromCoinGecko },
  ];

  for (const provider of providers) {
    try {
      const price = await provider.fn();
      if (price && price > 0) {
        cachedQuote = { price, updatedAt: Date.now() };
        return price;
      }
    } catch (err) {
      console.warn(`[solana] ${provider.name} SOL price fetch failed:`, err);
    }
  }

  if (cachedQuote && Date.now() - cachedQuote.updatedAt < MAX_STALE_MS) {
    console.warn("[solana] Using stale cached SOL price after provider failures");
    return cachedQuote.price;
  }

  throw new Error("Unable to fetch live SOL price from any provider");
}

/**
 * Fetches the live SOL/USD price and converts a USD amount into SOL.
 * Uses Jupiter -> Coinbase -> CoinGecko with short caching and timeout.
 */
export async function convertUsdToSol(usdAmount: number): Promise<{
  solAmount: number;
  solPriceUsd: number;
}> {
  const solPriceUsd = await getLiveSolPriceUsd();
  const solAmount = usdAmount / solPriceUsd;

  return {
    solAmount: Number(solAmount.toFixed(9)), // lamport-level precision
    solPriceUsd,
  };
}
