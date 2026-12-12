import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { prisma } from "@/lib/prisma";

async function migrateWalletPurchasesToUser(primaryUserId: string, publicKey: string) {
  const walletLocalEmail = `${publicKey}@wallet.local`;
  const walletSolanaEmail = `${publicKey}@wallet.solana`;

  const legacyWalletUsers = await prisma.user.findMany({
    where: {
      OR: [
        { email: { in: [walletLocalEmail, walletSolanaEmail] } },
        { walletAddress: publicKey },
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

export const authOptions: NextAuthOptions = {
  providers: [
    GoogleProvider({
      clientId: process.env.GOOGLE_CLIENT_ID as string,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET as string,
    }),
    CredentialsProvider({
      id: "solana",
      name: "Solana Wallet",
      credentials: {
        publicKey: { label: "Public Key", type: "text" },
        signature: { label: "Signature", type: "text" },
        message: { label: "Message", type: "text" },
        currentEmail: { label: "Current Session Email", type: "text" },
      },
      async authorize(credentials) {
        if (!credentials?.publicKey || !credentials?.signature || !credentials?.message) {
          return null;
        }
        const publicKeyBytes = new PublicKey(credentials.publicKey).toBytes();
        const signatureBytes = bs58.decode(credentials.signature);
        const messageBytes = new TextEncoder().encode(credentials.message);

        const verified = nacl.sign.detached.verify(messageBytes, signatureBytes, publicKeyBytes);
        if (!verified) return null;

        const walletLocalEmail = `${credentials.publicKey}@wallet.local`;
        const currentEmail = credentials.currentEmail?.trim().toLowerCase();

        if (
          currentEmail &&
          !currentEmail.endsWith("@wallet.local") &&
          !currentEmail.endsWith("@wallet.solana")
        ) {
          const primaryUser = await prisma.user.upsert({
            where: { email: currentEmail },
            update: { walletAddress: credentials.publicKey },
            create: {
              email: currentEmail,
              walletAddress: credentials.publicKey,
            },
          });

          await migrateWalletPurchasesToUser(primaryUser.id, credentials.publicKey);

          return {
            id: primaryUser.id,
            email: primaryUser.email,
            name: primaryUser.name || primaryUser.email,
          };
        }

        // Se a carteira já estiver vinculada a algum usuário (ex.: conta Google anterior), reutiliza ele
        const linkedUser = await prisma.user.findFirst({
          where: { walletAddress: credentials.publicKey },
        });

        if (linkedUser) {
          return {
            id: linkedUser.id,
            email: linkedUser.email,
            name: linkedUser.name || credentials.publicKey,
          };
        }

        const walletUser = await prisma.user.upsert({
          where: { email: walletLocalEmail },
          update: { walletAddress: credentials.publicKey },
          create: {
            email: walletLocalEmail,
            walletAddress: credentials.publicKey,
          },
        });

        return {
          id: walletUser.id,
          email: walletUser.email,
          name: credentials.publicKey,
        };
      },
    }),
  ],
  session: { strategy: "jwt" },
  pages: {
    signIn: "/",
  },
  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google" && user?.email) {
        const normalizedEmail = user.email.trim().toLowerCase();
        try {
          const dbUser = await prisma.user.upsert({
            where: { email: normalizedEmail },
            update: {
              name: user.name || undefined,
            },
            create: {
              email: normalizedEmail,
              name: user.name || normalizedEmail.split("@")[0],
            },
            select: { id: true, walletAddress: true },
          });

          user.id = dbUser.id;
          user.email = normalizedEmail;

          if (dbUser.walletAddress) {
            await migrateWalletPurchasesToUser(dbUser.id, dbUser.walletAddress);
          }
        } catch (err) {
          console.error("Error syncing Google user on signIn:", err);
        }
      }
      return true;
    },
    async jwt({ token, user }) {
      if (user?.email) {
        token.email = user.email.trim().toLowerCase();
      }
      if (user?.id) {
        token.uid = user.id;
      }

      if (token.email) {
        const normalizedEmail = String(token.email).trim().toLowerCase();
        token.email = normalizedEmail;
        try {
          const dbUser = await prisma.user.findFirst({
            where: {
              email: {
                equals: normalizedEmail,
                mode: "insensitive",
              },
            },
            select: { id: true },
          });

          if (dbUser?.id) {
            token.uid = dbUser.id;
          }
        } catch {
          // Mantém token atual em caso de oscilação de rede com o banco
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        const normalizedEmail =
          typeof token.email === "string"
            ? token.email.trim().toLowerCase()
            : session.user.email?.trim().toLowerCase();

        if (normalizedEmail) {
          session.user.email = normalizedEmail;
          try {
            const dbUser = await prisma.user.findFirst({
              where: {
                email: {
                  equals: normalizedEmail,
                  mode: "insensitive",
                },
              },
              select: { id: true },
            });

            if (dbUser?.id) {
              (session.user as { id?: string }).id = dbUser.id;
              return session;
            }
          } catch {
            // Fallback para token.uid se houver oscilação momentânea no banco
          }
        }

        (session.user as { id?: string }).id =
          (token.uid as string | undefined) || token.sub;
      }
      return session;
    },
  },
};
