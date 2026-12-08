import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";
import nacl from "tweetnacl";
import bs58 from "bs58";

export async function POST(req: Request) {
  try {
    const { publicKey, signature, message } = await req.json();

    if (!publicKey || !signature || !message) {
      return NextResponse.json({ error: "Missing parameters" }, { status: 400 });
    }

    // 1. Validar a assinatura da carteira (Solana / Ed25519)
    const signatureUint8 = bs58.decode(signature);
    const messageUint8 = new TextEncoder().encode(message);
    const pubKeyUint8 = bs58.decode(publicKey);

    const isValid = nacl.sign.detached.verify(messageUint8, signatureUint8, pubKeyUint8);

    if (!isValid) {
      return NextResponse.json({ error: "Invalid wallet signature" }, { status: 401 });
    }

    const walletEmail = `${publicKey}@wallet.solana`;
    const session = await getServerSession(authOptions);

    let user = null;

    // 2. Se já existe sessão ativa (ex.: Google), vincula e migra compras para esse User
    if (session?.user?.email) {
      user = await prisma.user.findUnique({
        where: { email: session.user.email },
      });

      const walletUser = await prisma.user.findFirst({
        where: { email: walletEmail },
      });

      if (user && walletUser && walletUser.id !== user.id) {
        await prisma.purchaseLog.updateMany({
          where: { userId: walletUser.id },
          data: { userId: user.id },
        });
      }
    }

    // 3. Caso não haja sessão ativa, busca ou cria o usuário da carteira
    if (!user) {
      user = await prisma.user.findFirst({
        where: { email: walletEmail },
      });

      if (!user) {
        user = await prisma.user.create({
          data: {
            email: walletEmail,
            role: "USER",
          },
        });
      }
    }

    return NextResponse.json({
      success: true,
      user,
      walletAddress: publicKey,
    });
  } catch (error) {
    console.error("Wallet authentication error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}