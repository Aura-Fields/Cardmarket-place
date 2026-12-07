const COINGECKO_URL =
  "https://api.coingecko.com/api/v3/simple/price?ids=solana&vs_currencies=usd";

interface CoinGeckoResponse {
  solana: { usd: number };
}

/**
 * Fetches the live SOL/USD price and converts a USD amount into SOL.
 * Throws if CoinGecko is unreachable so the caller can surface a checkout error
 * rather than silently charging the wrong amount.
 */
export async function convertUsdToSol(usdAmount: number): Promise<{
  solAmount: number;
  solPriceUsd: number;
}> {
  const res = await fetch(COINGECKO_URL, {
    // Always get a fresh quote at the moment of checkout — never cache.
    cache: "no-store",
  });

  if (!res.ok) {
    throw new Error(`CoinGecko price fetch failed with status ${res.status}`);
  }

  const data: CoinGeckoResponse = await res.json();
  const solPriceUsd = data.solana?.usd;

  if (!solPriceUsd || solPriceUsd <= 0) {
    throw new Error("Invalid SOL price returned from CoinGecko");
  }

  const solAmount = usdAmount / solPriceUsd;

  return {
    solAmount: Number(solAmount.toFixed(9)), // lamport-level precision
    solPriceUsd,
  };
}
