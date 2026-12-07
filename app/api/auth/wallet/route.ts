import { NextResponse } from "next/server";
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

    // 2. Garantir ou criar o usuário no seu banco de dados atrelado à Wallet Address
    let user = await prisma.user.findFirst({
      where: { email: `${publicKey}@wallet.solana` }, // Usa o endereço como identificador único
    });

    if (!user) {
      user = await prisma.user.create({
        data: {
          email: `${publicKey}@wallet.solana`,
          role: "USER",
        },
      });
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
