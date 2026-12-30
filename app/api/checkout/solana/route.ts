import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { Connection, LAMPORTS_PER_SOL, PublicKey, clusterApiUrl } from "@solana/web3.js";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

const bodySchema = z.object({
  cardId: z.string().uuid(),
  usdAmount: z.number().min(1).max(100_000),
  solAmount: z.number().positive(),
  txSignature: z.string().min(32),
  buyerWalletAddress: z.string().optional(),
  predictionText: z.string().optional(),
});

const rpcUrl =
  process.env.SOLANA_RPC_URL ||
  process.env.NEXT_PUBLIC_SOLANA_RPC_URL ||
  clusterApiUrl("mainnet-beta");

const TREASURY_WALLET = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;

const connection = new Connection(rpcUrl, "confirmed");

function parseValidSolanaAddress(value?: string | null): string | null {
  if (!value) return null;
  try {
    return new PublicKey(value.trim()).toBase58();
  } catch {
    return null;
  }
}

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function notifyFollowersOnPurchase(params: {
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
    console.error("Failed to dispatch follower notifications on Solana checkout:", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    const rawEmail = session?.user?.email?.trim().toLowerCase();
    if (!session || !rawEmail) {
      return NextResponse.json({ error: "Not authenticated" }, { status: 401 });
    }

    const sessionName = session.user?.name || rawEmail.split("@")[0];

    if (!TREASURY_WALLET) {
      console.error("NEXT_PUBLIC_ADMIN_WALLET_ADDRESS is not configured");
      return NextResponse.json({ error: "Payment configuration error" }, { status: 500 });
    }

    const parsed = bodySchema.safeParse(await req.json());
    if (!parsed.success) {
      return NextResponse.json(
        { error: parsed.error.issues[0]?.message },
        { status: 400 }
      );
    }

    const { cardId, usdAmount, solAmount, txSignature, buyerWalletAddress, predictionText } =
      parsed.data;

    // Fast-path idempotency check antes de consultar RPC
    const existingTx = await prisma.purchaseLog.findFirst({
      where: { txSignature },
      select: { id: true },
    });
    if (existingTx) {
      console.log("[checkout/solana] Duplicate tx skipped (fast-path):", {
        purchaseId: existingTx.id,
        cardId,
        txSignature,
      });
      return NextResponse.json(
        { message: "Transaction already processed.", purchaseId: existingTx.id, txSignature },
        { status: 200 }
      );
    }

    const card = await prisma.card.findUnique({ where: { id: cardId } });
    if (!card || card.isSold) {
      return NextResponse.json({ error: "Card unavailable or already sold" }, { status: 409 });
    }

    let confirmed = false;
    for (let i = 0; i < 12; i++) {
      const status = await connection.getSignatureStatus(txSignature, {
        searchTransactionHistory: true,
      });

      if (status.value?.err) {
        return NextResponse.json(
          { error: "Transaction failed on Solana blockchain" },
          { status: 400 }
        );
      }

      if (
        status.value?.confirmationStatus === "confirmed" ||
        status.value?.confirmationStatus === "finalized"
      ) {
        confirmed = true;
        break;
      }

      await new Promise((resolve) => setTimeout(resolve, 1500));
    }

    if (!confirmed) {
      return NextResponse.json(
        { error: "Transaction confirmation timed out. Please retry verification." },
        { status: 408 }
      );
    }

    const txDetails = await connection.getParsedTransaction(txSignature, {
      commitment: "confirmed",
      maxSupportedTransactionVersion: 0,
    });

    if (!txDetails || txDetails.meta?.err) {
      return NextResponse.json(
        { error: "Unable to verify confirmed transaction details" },
        { status: 400 }
      );
    }

    const treasuryPubkey = new PublicKey(TREASURY_WALLET).toBase58();
    const accountKeys = txDetails.transaction.message.accountKeys.map((k) =>
      k.pubkey.toBase58()
    );
    const treasuryIndex = accountKeys.indexOf(treasuryPubkey);

    if (treasuryIndex === -1 || !txDetails.meta) {
      return NextResponse.json(
        { error: "Payment was not sent to the official marketplace wallet" },
        { status: 400 }
      );
    }

    const preBalance = txDetails.meta.preBalances[treasuryIndex] ?? 0;
    const postBalance = txDetails.meta.postBalances[treasuryIndex] ?? 0;
    const receivedLamports = postBalance - preBalance;
    const expectedLamports = Math.round(solAmount * LAMPORTS_PER_SOL);

    if (receivedLamports < expectedLamports * 0.99) {
      return NextResponse.json(
        { error: "Insufficient SOL amount received on-chain" },
        { status: 400 }
      );
    }

    const onChainPayer = parseValidSolanaAddress(accountKeys[0]);
    const candidateOwner = parseValidSolanaAddress(buyerWalletAddress) || onChainPayer;

    const result = await prisma.$transaction(async (tx) => {
      // 1. Checagem de idempotência dentro da transação
      const duplicateTx = await tx.purchaseLog.findFirst({
        where: { txSignature },
        select: { id: true, userId: true },
      });
      if (duplicateTx) {
        return { purchaseLog: duplicateTx, userId: duplicateTx.userId, alreadyProcessed: true };
      }

      const user = await tx.user.upsert({
        where: { email: rawEmail },
        update: {},
        create: {
          email: rawEmail,
          name: sessionName,
        },
      });

      let safeOwnerAddress: string | null = null;
      if (candidateOwner) {
        const walletOwnerUser = await tx.user.findFirst({
          where: { walletAddress: candidateOwner },
          select: { id: true },
        });
        if (!walletOwnerUser || walletOwnerUser.id === user.id) {
          safeOwnerAddress = candidateOwner;
        }
      }

      // 2. Lock atômico: só marca como vendido se isSold ainda for false no banco
      const claimResult = await tx.card.updateMany({
        where: { id: cardId, isSold: false },
        data: {
          isSold: true,
          soldPriceUsd: usdAmount,
          ...(safeOwnerAddress ? { ownerAddress: safeOwnerAddress } : {}),
        },
      });

      if (claimResult.count === 0) {
        throw new Error("CARD_ALREADY_SOLD");
      }

      const purchaseLog = await tx.purchaseLog.create({
        data: {
          userId: user.id,
          cardId,
          priceUsd: usdAmount,
          solAmount,
          paymentMethod: "SOLANA",
          txSignature,
          buyReason: predictionText || null,
        },
      });

      if (predictionText) {
        await tx.predictionPool.create({
          data: {
            purchaseId: purchaseLog.id,
            targetPrice: usdAmount,
            status: "OPEN",
          },
        });
      }

      return { purchaseLog, userId: user.id, alreadyProcessed: false };
    });

    if (!result.alreadyProcessed) {
      await notifyFollowersOnPurchase({
        actorId: result.userId,
        cardTitle: card.title,
        hasPrediction: Boolean(predictionText),
      });
    }

    console.log("[checkout/solana] Purchase verified:", {
      purchaseId: result.purchaseLog.id,
      userId: result.userId,
      cardId,
      usdAmount,
      solAmount,
      txSignature,
      alreadyProcessed: result.alreadyProcessed,
    });

    return NextResponse.json(
      {
        message: "Purchase verified and registered.",
        purchaseId: result.purchaseLog.id,
        txSignature,
      },
      { status: 200 }
    );
  } catch (error: any) {
    if (error?.message === "CARD_ALREADY_SOLD") {
      return NextResponse.json(
        { error: "Card unavailable or already sold" },
        { status: 409 }
      );
    }
    console.error("Error in checkout/solana:", error);
    return NextResponse.json(
      { error: "Internal server error" },
      { status: 500 }
    );
  }
}
