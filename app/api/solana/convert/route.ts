import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { convertUsdToSol } from "@/lib/solana";

const bodySchema = z.object({
  usdAmount: z
    .number()
    .min(1, "Minimum purchase is $1 USD")
    .max(100_000, "Maximum purchase is $100,000 USD"),
});

/**
 * POST /api/solana/convert
 * Body: { usdAmount: number }
 * Returns the exact SOL amount to charge for the given USD input,
 * quoted live from CoinGecko at the moment of the request.
 *
 * This is called the instant a user opens the Solana checkout step,
 * and again immediately before the transaction is signed, so the
 * quote used on-chain is never more than a few seconds stale.
 */
export async function POST(req: NextRequest) {
  try {
    const json = await req.json();
    const parsed = bodySchema.safeParse(json);

    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message ?? "Invalid input" },
        { status: 400 }
      );
    }

    const { usdAmount } = parsed.data;
    const { solAmount, solPriceUsd } = await convertUsdToSol(usdAmount);

    return NextResponse.json({
      usdAmount,
      solAmount,
      solPriceUsd,
      quotedAt: new Date().toISOString(),
    });
  } catch (err) {
    console.error("[/api/solana/convert] error:", err);
    return NextResponse.json(
      { error: "Unable to fetch live SOL price. Please try again." },
      { status: 502 }
    );
  }
}

// Convenience GET for quick manual testing / health checks:
// /api/solana/convert?usd=25
export async function GET(req: NextRequest) {
  const usd = Number(req.nextUrl.searchParams.get("usd") ?? "0");
  const parsed = bodySchema.safeParse({ usdAmount: usd });

  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid input" },
      { status: 400 }
    );
  }

  try {
    const { solAmount, solPriceUsd } = await convertUsdToSol(parsed.data.usdAmount);
    return NextResponse.json({ usdAmount: usd, solAmount, solPriceUsd });
  } catch (err) {
    console.error("[/api/solana/convert] error:", err);
    return NextResponse.json({ error: "Unable to fetch live SOL price." }, { status: 502 });
  }
}
