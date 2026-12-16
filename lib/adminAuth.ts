import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function verifyAdminRequest(): Promise<boolean> {
  const session = await getServerSession(authOptions);
  const rawEmail = session?.user?.email?.trim().toLowerCase();
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id;

  if (!rawEmail && !sessionUserId) {
    return false;
  }

  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS?.trim().toLowerCase();
  const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS?.trim();

  if (
    adminEmail &&
    rawEmail === adminEmail &&
    !rawEmail.endsWith("@wallet.local") &&
    !rawEmail.endsWith("@wallet.solana")
  ) {
    return true;
  }

  if (adminWallet && rawEmail === `${adminWallet.toLowerCase()}@wallet.local`) {
    return true;
  }

  const dbUser = await prisma.user.findFirst({
    where: sessionUserId
      ? { id: sessionUserId }
      : { email: { equals: rawEmail!, mode: "insensitive" } },
    select: {
      role: true,
      email: true,
      walletAddress: true,
    },
  });

  if (!dbUser) {
    return false;
  }

  if (dbUser.role === "ADMIN") {
    return true;
  }

  const dbEmail = dbUser.email?.trim().toLowerCase();
  if (
    adminEmail &&
    dbEmail === adminEmail &&
    !dbEmail.endsWith("@wallet.local") &&
    !dbEmail.endsWith("@wallet.solana")
  ) {
    return true;
  }

  if (adminWallet && dbUser.walletAddress?.trim() === adminWallet) {
    return true;
  }

  return false;
}