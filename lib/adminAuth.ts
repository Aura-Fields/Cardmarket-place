import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function verifyAdminRequest(walletAddressHeader?: string | null) {
  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS;
  const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;

  // 1. Verifica via sessão NextAuth (Google)
  const session = await getServerSession(authOptions);
  if (session?.user?.email) {
    if (adminEmail && session.user.email === adminEmail) {
      return true;
    }
    const dbUser = await prisma.user.findUnique({
      where: { email: session.user.email },
      select: { role: true },
    });
    if (dbUser?.role === "ADMIN") {
      return true;
    }
  }

  // 2. Fallback caso o painel envie o header x-wallet-address
  if (walletAddressHeader && adminWallet && walletAddressHeader === adminWallet) {
    return true;
  }

  return false;
}