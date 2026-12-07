"use client";

import { useState } from "react";
import type { MarketCard } from "./CardGrid";
import FlipCard from "./FlipCard";
import { useConnection, useWallet } from "@solana/wallet-adapter-react";
import { PublicKey } from "@solana/web3.js";

const MIN_USD = 1;
const MAX_USD = 10_000_000;

export default function CardDetail({
  card,
  onClose,
}: {
  card: MarketCard;
  onClose: () => void;
}) {
  const [usdAmount, setUsdAmount] = useState<number>(25);
  const [loading, setLoading] = useState<"stripe" | "solana" | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Hooks da Solana
  const { connection } = useConnection();
  const { publicKey, sendTransaction, connected } = useWallet();

  // Trava de segurança: se o card já está vendido ou possui dono
  const isAlreadyOwned = Boolean(card.isSold || card.ownerAddress);
  const clampedValid = usdAmount >= MIN_USD && usdAmount <= MAX_USD;

  async function payWithStripe() {
    setError(null);
    setLoading("stripe");
    try {
      const res = await fetch("/api/checkout/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ cardId: card.id, usdAmount }),
      });
      const raw = await res.text();
      let data: { error?: string; url?: string } = {};
      if (raw) {
        try {
          data = JSON.parse(raw);
        } catch {
          throw new Error(`Invalid server response (${res.status})`);
        }
      }
      if (!res.ok) throw new Error(data.error || `Checkout failed (${res.status})`);
      if (!data.url) throw new Error("Missing checkout URL from server");
      window.location.href = data.url;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Something went wrong");
    } finally {
      setLoading(null);
    }
  }

  async function payWithSolana() {
    setError(null);
    setLoading("solana");

    try {
      if (!connected || !publicKey) {
        throw new Error("Please connect your Solana wallet first.");
      }

      // Valida o endereço do admin
      const adminWalletAddress = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;
      if (!adminWalletAddress) {
        throw new Error(
          "Admin wallet address is not configured in .env.local (NEXT_PUBLIC_ADMIN_WALLET_ADDRESS)"
        );
      }

      let adminPublicKey: PublicKey;
      try {
        adminPublicKey = new PublicKey(adminWalletAddress);
      } catch (err) {
        throw new Error("Invalid admin wallet address configured in environment.");
      }

      // Proteção extra: evitar transferir de você para você mesmo
      if (publicKey.equals(adminPublicKey)) {
        throw new Error(
          "Buyer and Admin wallets are identical. Please switch to a different wallet to test purchase."
        );
      }

      // 1. Cotação de SOL baseada em USD
      const quoteRes = await fetch("/api/solana/convert", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ usdAmount }),
      });
      const quote = await quoteRes.json();
      if (!quoteRes.ok)
        throw new Error(quote.error || "Could not retrieve SOL price quote.");

      const solAmount = quote.solAmount;
      const lamports = Math.floor(Number(solAmount) * 1_000_000_000);

      // 2. Consulta de Priority Fee Dinâmica na Helius
      const rpcUrl =
        process.env.NEXT_PUBLIC_SOLANA_RPC_URL || connection.rpcEndpoint;

      let dynamicPriorityFee = 200_000; // Fallback de 200k micro-lamports

      try {
        const feeRes = await fetch(rpcUrl, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            jsonrpc: "2.0",
            id: "get-priority-fee",
            method: "getPriorityFeeEstimate",
            params: [
              {
                accountKeys: [publicKey.toBase58(), adminPublicKey.toBase58()],
                options: { priorityLevel: "High" },
              },
            ],
          }),
        });

        const feeData = await feeRes.json();
        if (feeData.result?.priorityFeeEstimate) {
          dynamicPriorityFee = Math.max(
            Math.ceil(feeData.result.priorityFeeEstimate),
            50_000
          );
        }
      } catch (feeError) {
        console.warn(
          "Could not retrieve dynamic priority fee from Helius. Using fallback:",
          feeError
        );
      }

      // 3. Busca o blockhash com commitment "confirmed" para sincronia com simulação
      const { blockhash, lastValidBlockHeight } =
        await connection.getLatestBlockhash("confirmed");

      // 4. Monta a Transação (VersionedTransaction v0)
      const {
        TransactionMessage,
        VersionedTransaction,
        SystemProgram,
        ComputeBudgetProgram,
      } = await import("@solana/web3.js");

      const priorityFeeInstruction = ComputeBudgetProgram.setComputeUnitPrice({
        microLamports: dynamicPriorityFee,
      });

      const transferInstruction = SystemProgram.transfer({
        fromPubkey: publicKey,
        toPubkey: adminPublicKey,
        lamports: BigInt(lamports),
      });

      const messageV0 = new TransactionMessage({
        payerKey: publicKey,
        recentBlockhash: blockhash,
        instructions: [priorityFeeInstruction, transferInstruction],
      }).compileToV0Message();

      const transaction = new VersionedTransaction(messageV0);

      // 5. Simulação Suave: Se der 'BlockhashNotFound' apenas avisa no log, sem travar o fluxo
      try {
        const simulation = await connection.simulateTransaction(transaction);
        if (
          simulation.value.err &&
          JSON.stringify(simulation.value.err) !== '"BlockhashNotFound"'
        ) {
          console.error("Simulation error:", simulation.value.err);
        }
      } catch (simErr) {
        console.warn("Simulation check skipped due to node latency:", simErr);
      }

      // 6. Envia a transação
      const txSignature = await sendTransaction(transaction, connection, {
        skipPreflight: true,
        maxRetries: 3,
      });

      // 7. Aguarda confirmação na blockchain
      const confirmation = await connection.confirmTransaction(
        {
          signature: txSignature,
          blockhash,
          lastValidBlockHeight,
        },
        "confirmed"
      );

      if (confirmation.value.err) {
        throw new Error("Transaction was rejected on-chain.");
      }

      // 8. Confirmação no backend com timeout estendido e fallback
      let confirmRes: Response | null = null;
      let confirmData: any = {};

      try {
        confirmRes = await fetch("/api/checkout/solana", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            cardId: card.id,
            usdAmount,
            solAmount,
            txSignature,
            buyerWalletAddress: publicKey.toBase58(),
          }),
        });

        confirmData = await confirmRes.json();
      } catch (fetchErr) {
        throw new Error(
          "Payment succeeded on-chain, but the server took too long to confirm. Please refresh the page to check your balance."
        );
      }

      if (!confirmRes || !confirmRes.ok) {
        throw new Error(
          confirmData.error || "Failed to register transaction on the server."
        );
      }

      // 9. Redireciona para sucesso
      const searchParams = new URLSearchParams({
        cardId: card.id,
        amount: usdAmount.toString(),
        method: "solana",
      });

      window.location.href = `/success?${searchParams.toString()}`;
    } catch (e: any) {
      console.error("Detailed Solana Error:", e);

      let friendlyMessage = "Something went wrong during payment.";

      if (
        e.message?.includes("User rejected the request") ||
        e.code === 4001
      ) {
        friendlyMessage =
          "Purchase canceled: You declined the signature request in your wallet.";
      } else if (
        e.message?.includes("blockhash not found") ||
        e.message?.includes("Transaction expired") ||
        e.name === "TransactionExpiredBlockheightExceededError"
      ) {
        friendlyMessage =
          "Network timed out (Blockhash expired). Please try clicking purchase again.";
      } else if (
        e.message?.includes("insufficient funds") ||
        e.message?.includes("debited account would exceed allowed chain")
      ) {
        friendlyMessage =
          "Insufficient balance: You do not have enough SOL to cover the price and network fees.";
      } else if (
        e.message?.includes("fetch failed") ||
        e.message?.includes("timeout")
      ) {
        friendlyMessage =
          "Network connection issue. Please verify your internet connection and try again.";
      } else if (e instanceof Error) {
        friendlyMessage = e.message;
      }

      setError(friendlyMessage);
    } finally {
      setLoading(null);
    }
  }

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center backdrop-blur-xl bg-black/60 p-4 overflow-y-auto">
      <div className="w-full max-w-md my-auto">
        <button
          onClick={onClose}
          aria-label="Back to marketplace"
          className="focus-ring mb-4 mx-auto flex items-center justify-center h-10 w-10 rounded-full bg-obsidian border border-amethyst/40 text-amethyst hover:bg-amethyst/10 transition-colors"
        >
          <svg
            width="18"
            height="18"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            strokeWidth="2"
          >
            <path d="M21 4H8l-7 8 7 8h13a2 2 0 0 0 2-2V6a2 2 0 0 0-2-2z" />
            <line x1="18" y1="9" x2="12" y2="15" />
            <line x1="12" y1="9" x2="18" y2="15" />
          </svg>
        </button>

        <div className="card-frame">
          <div className="card-inner p-5">
            <div className="w-full mb-4">
              <FlipCard card={card} />
            </div>

            <h2 className="text-xl font-bold mb-1">{card.title}</h2>
            <p className="text-sm text-zinc-400 mb-4">{card.description}</p>

            <label
              htmlFor="usdAmount"
              className="block text-xs text-zinc-400 mb-1"
            >
              Amount (USD)
            </label>
            <input
              id="usdAmount"
              type="number"
              min={MIN_USD}
              max={MAX_USD}
              value={usdAmount || ""}
              onChange={(e) =>
                setUsdAmount(e.target.value === "" ? 0 : Number(e.target.value))
              }
              disabled={isAlreadyOwned}
              className="focus-ring w-full mb-1 rounded-md bg-carbon border border-zinc-700 px-3 py-2 text-sm text-zinc-100 disabled:opacity-50"
            />
            {!clampedValid && (
              <p className="text-xs text-red-400 mb-2">
                Enter an amount between ${MIN_USD} and ${MAX_USD.toLocaleString()}.
              </p>
            )}

            {error && <p className="text-xs text-red-400 mb-2">{error}</p>}

            <div className="grid grid-cols-2 gap-3 mt-4">
              <button
                onClick={payWithStripe}
                disabled={!clampedValid || loading !== null || isAlreadyOwned}
                className="focus-ring rounded-md bg-amethyst hover:bg-amethyst-dim disabled:opacity-50 py-2.5 text-sm font-medium transition-colors"
              >
                {loading === "stripe"
                  ? "Redirecting..."
                  : isAlreadyOwned
                  ? "Card Sold"
                  : "Pay with Stripe"}
              </button>

              <button
                onClick={payWithSolana}
                disabled={
                  !clampedValid ||
                  loading !== null ||
                  !connected ||
                  isAlreadyOwned
                }
                className="focus-ring rounded-md border border-amethyst text-amethyst hover:bg-amethyst/10 disabled:opacity-50 py-2.5 text-sm font-medium transition-colors"
              >
                {loading === "solana"
                  ? "Processing..."
                  : isAlreadyOwned
                  ? "Card Sold"
                  : connected
                  ? "Pay with Solana"
                  : "Connect Wallet First"}
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
