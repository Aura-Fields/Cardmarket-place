import { NextRequest, NextResponse } from "next/server";
import Stripe from "stripe";
import { prisma } from "@/lib/prisma";

const stripe = new Stripe(process.env.STRIPE_SECRET_KEY as string, {
  apiVersion: "2024-06-20",
});

const USD_TO_BRL_RATE = Number(process.env.USD_TO_BRL_RATE || "5.5");

function resolvePriceUsd(params: {
  currency: string;
  paidAmount: number;
  metadataUsdAmount: number;
}): number {
  const { currency, paidAmount, metadataUsdAmount } = params;

  if (Number.isFinite(metadataUsdAmount) && metadataUsdAmount > 0) {
    return Number(metadataUsdAmount.toFixed(2));
  }

  if (currency === "usd") {
    return Number(paidAmount.toFixed(2));
  }

  const safeRate =
    Number.isFinite(USD_TO_BRL_RATE) && USD_TO_BRL_RATE > 0
      ? USD_TO_BRL_RATE
      : 5.5;

  return Number((paidAmount / safeRate).toFixed(2));
}

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function notifyFollowersOnStripePurchase(params: {
  actorId: string;
  cardTitle: string;
  hasPrediction: boolean;
}) {
  try {
    const followers = await prisma.follow.findMany({
      where: { followingId: params.actorId },
      select: { followerId: true },
    });

    if (followers.length === 0) return;

    const actorAlias = formatPublicAlias(params.actorId);
    const link = `/collection/${encodeURIComponent(params.actorId)}`;

    const notificationsData = followers.flatMap((f) => {
      const items: Array<{
        recipientId: string;
        actorId: string;
        type: "FOLLOWED_PURCHASE" | "FOLLOWED_PREDICTION";
        title: string;
        message: string;
        link: string;
      }> = [
        {
          recipientId: f.followerId,
          actorId: params.actorId,
          type: "FOLLOWED_PURCHASE",
          title: "New Card Acquired",
          message: `${actorAlias} acquired "${params.cardTitle}".`,
          link,
        },
      ];

      if (params.hasPrediction) {
        items.push({
          recipientId: f.followerId,
          actorId: params.actorId,
          type: "FOLLOWED_PREDICTION",
          title: "New Prediction Opened",
          message: `${actorAlias} opened a new prediction on "${params.cardTitle}".`,
          link,
        });
      }

      return items;
    });

    await prisma.notification.createMany({
      data: notificationsData,
    });
  } catch (err) {
    console.error("Failed to dispatch follower notifications on Stripe webhook:", err);
  }
}

async function migrateLinkedWalletPurchases(primaryUserId: string, walletAddress: string) {
  const walletLocalEmail = `${walletAddress}@wallet.local`;
  const walletSolanaEmail = `${walletAddress}@wallet.solana`;

  const legacyWalletUsers = await prisma.user.findMany({
    where: {
      OR: [
        { email: { in: [walletLocalEmail, walletSolanaEmail] } },
        { walletAddress },
      ],
      id: { not: primaryUserId },
    },
    select: { id: true },
  });

  if (legacyWalletUsers.length > 0) {
    await prisma.purchaseLog.updateMany({
      where: { userId: { in: legacyWalletUsers.map((u) => u.id) } },
      data: { userId: primaryUserId },
    });
  }
}

export async function POST(req: NextRequest) {
  const webhookSecret = process.env.STRIPE_WEBHOOK_SECRET?.trim();
  const signature = req.headers.get("stripe-signature");

  if (!webhookSecret || !signature) {
    return NextResponse.json(
      { error: "Missing Stripe webhook secret or signature" },
      { status: 400 }
    );
  }

  let event: Stripe.Event;

  try {
    const rawBody = await req.text();
    event = stripe.webhooks.constructEvent(rawBody, signature, webhookSecret);
  } catch (err: any) {
    console.error("Webhook signature verification failed:", err.message);
    return NextResponse.json({ error: "Invalid signature" }, { status: 400 });
  }

  if (event.type === "checkout.session.completed") {
    const session = event.data.object as Stripe.Checkout.Session;
    const stripeSessionId = session.id;
    const cardId = session.metadata?.cardId;
    const userEmail =
      session.metadata?.userEmail?.trim().toLowerCase() ||
      session.customer_details?.email?.trim().toLowerCase() ||
      "";
    const predictionText = session.metadata?.predictionText?.trim() || "";
    const currency = (
      session.metadata?.currency ||
      session.currency ||
      "brl"
    ).toLowerCase();
    const paidAmount =
      Number(session.metadata?.amount) ||
      (session.amount_total ? session.amount_total / 100 : 0);
    const metadataUsdAmount = Number(session.metadata?.usdAmount);

    if (!cardId || !userEmail || paidAmount <= 0) {
      console.error("Missing required metadata in Stripe session:", {
        cardId,
        userEmail,
        paidAmount,
      });
      return NextResponse.json(
        { error: "Missing required metadata in Stripe session" },
        { status: 400 }
      );
    }

    const priceUsd = resolvePriceUsd({
      currency,
      paidAmount,
      metadataUsdAmount,
    });

    try {
      const card = await prisma.card.findUnique({
        where: { id: cardId },
      });

      if (!card) {
        return NextResponse.json(
          { error: `Card not found for id ${cardId}` },
          { status: 404 }
        );
      }

      const user = await prisma.user.upsert({
        where: { email: userEmail },
        update: {},
        create: {
          email: userEmail,
          name: session.customer_details?.name || userEmail.split("@")[0],
        },
      });

      if (user.walletAddress) {
        await migrateLinkedWalletPurchases(user.id, user.walletAddress);
      }

      const txResult = await prisma.$transaction(
        async (tx) => {
          // 1. Idempotência por stripeSessionId ou compra já registrada para este card
          const existingPurchase = await tx.purchaseLog.findFirst({
            where: {
              OR: [
                { txSignature: stripeSessionId },
                { cardId, paymentMethod: "STRIPE" },
              ],
            },
            select: { id: true },
          });

          if (existingPurchase) {
            return { alreadyProcessed: true };
          }

          // 2. Lock atômico no Card para impedir dupla venda simultânea
          const claimResult = await tx.card.updateMany({
            where: { id: cardId, isSold: false },
            data: {
              isSold: true,
              soldPriceUsd: priceUsd,
            },
          });

          if (claimResult.count === 0) {
            return { alreadyProcessed: true };
          }

          const purchase = await tx.purchaseLog.create({
            data: {
              userId: user.id,
              cardId,
              priceUsd,
              paymentMethod: "STRIPE",
              txSignature: stripeSessionId,
              buyReason: predictionText || null,
            },
          });

          if (predictionText) {
            await tx.predictionPool.create({
              data: {
                purchaseId: purchase.id,
                targetPrice: priceUsd,
                status: "OPEN",
              },
            });
          }

          return { alreadyProcessed: false };
        },
        {
          maxWait: 10000,
          timeout: 20000,
        }
      );

      if (txResult.alreadyProcessed) {
        return NextResponse.json({ received: true, alreadyProcessed: true });
      }

      await notifyFollowersOnStripePurchase({
        actorId: user.id,
        cardTitle: card.title,
        hasPrediction: Boolean(predictionText),
      });
    } catch (err: any) {
      console.error("Error fulfilling Stripe checkout session:", err);
      return NextResponse.json(
        { error: "Failed to fulfill order" },
        { status: 500 }
      );
    }
  }

  return NextResponse.json({ received: true });
}
