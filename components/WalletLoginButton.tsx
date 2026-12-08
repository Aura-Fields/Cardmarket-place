"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import { signIn, useSession } from "next-auth/react";
import bs58 from "bs58";
import { useState } from "react";

export function WalletLoginButton() {
  const { publicKey, signMessage, connected } = useWallet();
  const { data: session } = useSession();
  const [loading, setLoading] = useState(false);

  const handleWalletLogin = async () => {
    if (!publicKey || !signMessage) {
      alert("Please connect your Solana wallet first!");
      return;
    }

    try {
      setLoading(true);

      const messageText = `Sign in to Card Marketplace with wallet: ${publicKey.toBase58()}`;
      const encodedMessage = new TextEncoder().encode(messageText);

      const signature = await signMessage(encodedMessage);
      const signatureBase58 = bs58.encode(signature);

      const res = await signIn("solana", {
        publicKey: publicKey.toBase58(),
        signature: signatureBase58,
        message: messageText,
        currentEmail: session?.user?.email || "",
        redirect: false,
      });

      if (res?.ok) {
        window.location.reload();
      } else {
        alert(`Authentication failed: ${res?.error || "Unknown error"}`);
      }
    } catch (err: any) {
      console.error("Sign in failed:", err);
      alert("Authentication cancelled or failed.");
    } finally {
      setLoading(false);
    }
  };

  if (!connected) return null;

  return (
    <button
      onClick={handleWalletLogin}
      disabled={loading}
      className="px-4 py-2 bg-purple-600 hover:bg-purple-700 text-white font-semibold rounded-lg shadow-md transition-all duration-200 disabled:opacity-50"
    >
      {loading
        ? "Authenticating..."
        : session?.user?.email
        ? "Link Wallet to Account"
        : "Sign In with Wallet"}
    </button>
  );
}
