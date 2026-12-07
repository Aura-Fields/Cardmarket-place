import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const USD_TO_BRL_RATE = Number(process.env.USD_TO_BRL_RATE || "5.5");

function toUsdAmount(amount: number, currency: "brl" | "usd"): number {
  if (currency === "usd") {
    return Number(amount.toFixed(2));
  }
  const safeRate =
    Number.isFinite(USD_TO_BRL_RATE) && USD_TO_BRL_RATE > 0
      ? USD_TO_BRL_RATE
      : 5.5;
  return Number((amount / safeRate).toFixed(2));
}

const bodySchema = z.object({
  cardId: z.string().uuid(),
  amount: z.number().min(1).max(10_000_000).optional(),
  usdAmount: z.number().min(1).max(10_000_000).optional(),
  currency: z.enum(["brl", "usd"]).default("brl"),
  predictionText: z.string().optional(),
});

export async function POST(req: NextRequest) {
  try {
    if (!process.env.STRIPE_SECRET_KEY) {
      return NextResponse.json(
        { error: "Stripe is not configured" },
        { status: 500 }
      );
    }

    const stripe = new Stripe(process.env.STRIPE_SECRET_KEY, {
      apiVersion: "2024-06-20",
    });

    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message || "Invalid payload" },
        { status: 400 }
      );
    }

    const { cardId, amount, usdAmount, currency, predictionText } = parsed.data;
    const finalAmount = amount ?? usdAmount;

    if (!finalAmount) {
      return NextResponse.json(
        { error: "Amount is required" },
        { status: 400 }
      );
    }

    const card = await prisma.card.findUnique({ where: { id: cardId } });
    if (!card || !card.isActive) {
      return NextResponse.json({ error: "Card not available" }, { status: 404 });
    }

    if (card.isSold) {
      return NextResponse.json({ error: "Card already sold" }, { status: 409 });
    }

    const computedUsdAmount =
      currency === "usd" && typeof usdAmount === "number"
        ? Number(usdAmount.toFixed(2))
        : toUsdAmount(finalAmount, currency);

    const baseUrl = process.env.NEXTAUTH_URL || req.nextUrl.origin;
    const validImage =
      card.imageUrl && /^https?:\/\//i.test(card.imageUrl)
        ? [card.imageUrl]
        : undefined;

    const checkoutSession = await stripe.checkout.sessions.create({
      mode: "payment",
      payment_method_types: ["card"],
      line_items: [
        {
          price_data: {
            currency,
            product_data: {
              name: card.title,
              ...(validImage ? { images: validImage } : {}),
            },
            unit_amount: Math.round(finalAmount * 100),
          },
          quantity: 1,
        },
      ],
      metadata: {
        cardId,
        userEmail: session.user.email,
        amount: String(finalAmount),
        usdAmount: String(computedUsdAmount),
        currency,
        predictionText: predictionText || "",
      },
      success_url: `${baseUrl}/success?cardId=${cardId}&amount=${finalAmount}&currency=${currency}&method=stripe`,
      cancel_url: `${baseUrl}/?cancelled=1`,
    });

    return NextResponse.json({ url: checkoutSession.url });
  } catch (err: any) {
    console.error("POST /api/checkout/stripe error:", err);
    return NextResponse.json(
      { error: err?.message || "Internal server error" },
      { status: 500 }
    );
  }
}