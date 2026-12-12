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

    const signatureUint8 = bs58.decode(signature);
    const messageUint8 = new TextEncoder().encode(message);
    const pubKeyUint8 = bs58.decode(publicKey);

    const isValid = nacl.sign.detached.verify(messageUint8, signatureUint8, pubKeyUint8);
    if (!isValid) {
      return NextResponse.json({ error: "Invalid wallet signature" }, { status: 401 });
    }

    const walletSolanaEmail = `${publicKey}@wallet.solana`;
    const walletLocalEmail = `${publicKey}@wallet.local`;
    const session = await getServerSession(authOptions);
    const sessionEmail = session?.user?.email?.trim().toLowerCase();

    let user = null;

    if (sessionEmail) {
      user = await prisma.user.findFirst({
        where: {
          email: {
            equals: sessionEmail,
            mode: "insensitive",
          },
        },
      });

      if (user) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { walletAddress: publicKey },
        });
      }

      const legacyWalletUsers = await prisma.user.findMany({
        where: {
          OR: [
            { email: { in: [walletSolanaEmail, walletLocalEmail] } },
            { walletAddress: publicKey },
          ],
          ...(user ? { id: { not: user.id } } : {}),
        },
        select: { id: true },
      });

      if (user && legacyWalletUsers.length > 0) {
        await prisma.purchaseLog.updateMany({
          where: { userId: { in: legacyWalletUsers.map((u) => u.id) } },
          data: { userId: user.id },
        });
      }
    }

    if (!user) {
      user = await prisma.user.findFirst({
        where: {
          OR: [{ email: walletSolanaEmail }, { email: walletLocalEmail }],
        },
      });

      if (user) {
        user = await prisma.user.update({
          where: { id: user.id },
          data: { walletAddress: publicKey },
        });
      } else {
        user = await prisma.user.create({
          data: {
            email: walletSolanaEmail,
            name: publicKey,
            walletAddress: publicKey,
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
