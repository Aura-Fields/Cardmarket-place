"use client";

import { useWallet } from "@solana/wallet-adapter-react";
import bs58 from "bs58";
import { useState, useMemo } from "react";
import { createClient } from "@supabase/supabase-js";

export function WalletLoginButton() {
  const { publicKey, signMessage, connected } = useWallet();
  const [loading, setLoading] = useState(false);

  const supabase = useMemo(
    () =>
      createClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL || "https://placeholder.supabase.co",
        process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || "placeholder-key"
      ),
    []
  );

  const handleWalletLogin = async () => {
    if (!publicKey || !signMessage) {
      alert("Please connect your Solana wallet first!");
      return;
    }

    try {
      setLoading(true);

      // 1. Mensagem de desafio
      const messageText = `Sign in to Card Marketplace with wallet: ${publicKey.toBase58()}`;
      const encodedMessage = new TextEncoder().encode(messageText);

      // 2. Assinatura da carteira
      const signature = await signMessage(encodedMessage);
      const signatureBase58 = bs58.encode(signature);

      // 3. Validação no backend e geração da sessão Supabase
      const res = await fetch("/api/auth/wallet", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          publicKey: publicKey.toBase58(),
          signature: signatureBase58,
          message: messageText,
        }),
      });

      const data = await res.json();

      if (data.success && data.session) {
        // 4. Grava a sessão do Supabase no navegador
        await supabase.auth.setSession({
          access_token: data.session.access_token,
          refresh_token: data.session.refresh_token,
        });

        alert("Successfully authenticated with wallet!");
        window.location.reload();
      } else {
        alert(`Authentication failed: ${data.error || "Unknown error"}`);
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
      {loading ? "Authenticating..." : "Sign In with Wallet"}
    </button>
  );
}