import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

const schema = z.object({
  cardId: z.string().uuid(),
  predictionText: z.string().min(3).max(500),
});

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

async function notifyFollowersOnPrediction(params: {
  actorId: string;
  cardTitle: string;
}) {
  try {
    const followers = await prisma.follow.findMany({
      where: { followingId: params.actorId },
      select: { followerId: true },
    });

    if (followers.length === 0) return;

    const actorAlias = formatPublicAlias(params.actorId);
    const link = `/collection/${encodeURIComponent(params.actorId)}`;

    await prisma.notification.createMany({
      data: followers.map((f) => ({
        recipientId: f.followerId,
        actorId: params.actorId,
        type: "FOLLOWED_PREDICTION",
        title: "New Prediction Opened",
        message: `${actorAlias} opened a new prediction on "${params.cardTitle}".`,
        link,
      })),
    });
  } catch (err) {
    console.error("Failed to dispatch follower notifications on prediction create:", err);
  }
}

export async function POST(req: NextRequest) {
  try {
    const session = await getServerSession(authOptions);
    if (!session?.user?.email) {
      return NextResponse.json({ error: "Nao autenticado" }, { status: 401 });
    }

    const body = await req.json();
    const parsed = schema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: parsed.error.issues[0]?.message }, { status: 400 });
    }

    const { cardId, predictionText } = parsed.data;

    const user = await prisma.user.findUnique({
      where: { email: session.user.email },
    });

    if (!user) {
      return NextResponse.json({ error: "Usuario nao encontrado" }, { status: 404 });
    }

    const purchaseLog = await prisma.purchaseLog.findFirst({
      where: {
        userId: user.id,
        cardId: cardId,
      },
    });

    if (!purchaseLog) {
      return NextResponse.json(
        { error: "Voce precisa possuir esta carta na sua colecao para criar uma previsao" },
        { status: 403 }
      );
    }

    const card = await prisma.card.findUnique({
      where: { id: cardId },
    });

    if (!card) {
      return NextResponse.json({ error: "Carta nao encontrada" }, { status: 404 });
    }

    await prisma.purchaseLog.update({
      where: { id: purchaseLog.id },
      data: { buyReason: predictionText },
    });

    const existingPool = await prisma.predictionPool.findFirst({
      where: { purchaseId: purchaseLog.id },
    });

    if (!existingPool) {
      await prisma.predictionPool.create({
        data: {
          purchaseId: purchaseLog.id,
          targetPrice: purchaseLog.priceUsd ?? card.soldPriceUsd ?? 100,
          status: "OPEN",
        },
      });

      await notifyFollowersOnPrediction({
        actorId: user.id,
        cardTitle: card.title,
      });
    }

    return NextResponse.json({ success: true, message: "Previsao salva com sucesso" });
  } catch (error) {
    console.error("Erro ao salvar previsao:", error);
    return NextResponse.json({ error: "Erro interno ao processar a solicitacao" }, { status: 500 });
  }
}