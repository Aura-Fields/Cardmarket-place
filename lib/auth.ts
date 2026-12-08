import { NextAuthOptions } from "next-auth";
import GoogleProvider from "next-auth/providers/google";
import CredentialsProvider from "next-auth/providers/credentials";
import { PublicKey } from "@solana/web3.js";
import nacl from "tweetnacl";
import bs58 from "bs58";
import { prisma } from "@/lib/prisma";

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
        const walletSolanaEmail = `${credentials.publicKey}@wallet.solana`;

        const currentEmail = credentials.currentEmail?.trim();
        if (
          currentEmail &&
          !currentEmail.endsWith("@wallet.local") &&
          !currentEmail.endsWith("@wallet.solana")
        ) {
          const primaryUser = await prisma.user.upsert({
            where: { email: currentEmail },
            update: {},
            create: { email: currentEmail },
          });

          const legacyWalletUsers = await prisma.user.findMany({
            where: {
              email: { in: [walletLocalEmail, walletSolanaEmail] },
              id: { not: primaryUser.id },
            },
            select: { id: true },
          });

          if (legacyWalletUsers.length > 0) {
            await prisma.purchaseLog.updateMany({
              where: { userId: { in: legacyWalletUsers.map((u) => u.id) } },
              data: { userId: primaryUser.id },
            });
          }

          return {
            id: primaryUser.id,
            email: primaryUser.email,
            name: primaryUser.email,
          };
        }

        const walletUser = await prisma.user.upsert({
          where: { email: walletLocalEmail },
          update: {},
          create: { email: walletLocalEmail },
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
    async jwt({ token, user }) {
      if (user) {
        if (user.email) token.email = user.email;
        if (user.id) token.uid = user.id;
      }

      if (token.email) {
        try {
          const dbUser = await prisma.user.findUnique({
            where: { email: String(token.email) },
            select: { id: true },
          });
          if (dbUser?.id) {
            token.uid = dbUser.id;
          }
        } catch {
          // Evita quebrar a sessão em caso de oscilação de rede com o banco
        }
      }

      return token;
    },
    async session({ session, token }) {
      if (session.user) {
        session.user.email = token.email as string;
        (session.user as { id?: string }).id =
          (token.uid as string | undefined) || token.sub;
      }
      return session;
    },
  },
};
