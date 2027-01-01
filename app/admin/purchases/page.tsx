"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ExternalLink, Receipt, Search } from "lucide-react";

type MethodFilter = "ALL" | "SOLANA" | "STRIPE";

interface PurchaseItem {
  id: string;
  userId: string;
  cardId: string;
  priceUsd: number;
  solAmount?: number | null;
  paymentMethod: "SOLANA" | "STRIPE" | string;
  txSignature?: string | null;
  purchasedAt: string;
  card?: {
    id: string;
    title: string;
    imageUrl?: string | null;
  } | null;
  user?: {
    id: string;
    name?: string | null;
    email?: string | null;
    walletAddress?: string | null;
  } | null;
}

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

export default function AdminPurchasesPage() {
  const { data: session, status } = useSession();
  const { publicKey, connected } = useWallet();
  const router = useRouter();

  const [purchases, setPurchases] = useState<PurchaseItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [methodFilter, setMethodFilter] = useState<MethodFilter>("ALL");
  const [searchQuery, setSearchQuery] = useState("");

  useEffect(() => {
    if (status === "loading") return;

    const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;
    const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS;

    const isWalletAdmin =
      connected && publicKey && adminWallet && publicKey.toBase58() === adminWallet;
    const isEmailAdmin =
      session?.user?.email && adminEmail && session.user.email === adminEmail;

    if (!isWalletAdmin && !isEmailAdmin) {
      router.push("/");
    }
  }, [session, status, connected, publicKey, router]);

  useEffect(() => {
    const fetchPurchases = async () => {
      try {
        setLoading(true);
        const headers: Record<string, string> = {};
        if (publicKey) {
          headers["x-wallet-address"] = publicKey.toBase58();
        }
        const res = await fetch("/api/admin/purchases", { headers });
        if (res.ok) {
          const data = await res.json();
          setPurchases(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Failed to fetch purchase logs:", err);
      } finally {
        setLoading(false);
      }
    };

    fetchPurchases();
  }, [publicKey]);

  const counts = useMemo(() => {
    const solana = purchases.filter((p) => p.paymentMethod === "SOLANA").length;
    const stripe = purchases.filter((p) => p.paymentMethod === "STRIPE").length;
    const totalUsd = purchases.reduce((acc, p) => acc + Number(p.priceUsd || 0), 0);
    return { all: purchases.length, solana, stripe, totalUsd };
  }, [purchases]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return purchases.filter((item) => {
      if (methodFilter !== "ALL" && item.paymentMethod !== methodFilter) return false;
      if (!q) return true;

      const cardTitle = (item.card?.title || "").toLowerCase();
      const email = (item.user?.email || "").toLowerCase();
      const name = (item.user?.name || "").toLowerCase();
      const wallet = (item.user?.walletAddress || "").toLowerCase();
      const tx = (item.txSignature || "").toLowerCase();
      const userId = (item.userId || "").toLowerCase();
      return (
        cardTitle.includes(q) ||
        email.includes(q) ||
        name.includes(q) ||
        wallet.includes(q) ||
        tx.includes(q) ||
        userId.includes(q)
      );
    });
  }, [purchases, methodFilter, searchQuery]);

  if (status === "loading") {
    return (
      <div className="flex items-center justify-center min-h-screen bg-zinc-950 text-zinc-400">
        Verifying admin credentials...
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <main className="max-w-6xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl">
          <div className="flex items-center gap-3">
            <Receipt className="w-6 h-6 text-amber-400 shrink-0" />
            <div>
              <h1 className="text-2xl font-bold">Admin Purchase Logs</h1>
              <p className="text-sm text-zinc-400">
                Audit all completed Solana and Stripe card purchases.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs font-mono">
            <Link
              href="/admin"
              className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition"
            >
              Cards
            </Link>
            <Link
              href="/admin/predictions"
              className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition"
            >
              Prediction Pools
            </Link>
            <div className="px-3 py-2 rounded-lg bg-emerald-500/10 border border-emerald-500/30 text-emerald-300">
              Volume: <strong>${counts.totalUsd.toFixed(2)}</strong>
            </div>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "ALL", label: `All (${counts.all})` },
                { key: "SOLANA", label: `Solana (${counts.solana})` },
                { key: "STRIPE", label: `Stripe (${counts.stripe})` },
              ] as { key: MethodFilter; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setMethodFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                  methodFilter === tab.key
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search card, buyer, email or tx..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-700"
            />
          </div>
        </div>

        {/* Table */}
        <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-zinc-500 animate-pulse">
              Loading purchase logs...
            </div>
          ) : filtered.length === 0 ? (
            <div className="p-8 text-center font-mono text-xs text-zinc-500">
              No purchases found.
            </div>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs text-zinc-300">
                <thead className="bg-zinc-950 text-zinc-400 uppercase font-mono border-b border-zinc-800">
                  <tr>
                    <th className="p-4">Date</th>
                    <th className="p-4">Card</th>
                    <th className="p-4">Buyer</th>
                    <th className="p-4">Method</th>
                    <th className="p-4">Amount</th>
                    <th className="p-4">Tx / Reference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-zinc-800">
                  {filtered.map((item) => {
                    const isSolana = item.paymentMethod === "SOLANA";
                    const hasTx = Boolean(item.txSignature);
                    const solscanUrl =
                      isSolana && item.txSignature
                        ? `https://solscan.io/tx/${encodeURIComponent(item.txSignature)}`
                        : null;

                    return (
                      <tr key={item.id} className="hover:bg-zinc-800/30 transition">
                        <td className="p-4 font-mono text-zinc-400 whitespace-nowrap">
                          {new Date(item.purchasedAt).toLocaleString()}
                        </td>
                        <td className="p-4">
                          <div className="flex items-center gap-3">
                            <div className="w-8 h-11 rounded bg-zinc-950 border border-zinc-800 overflow-hidden shrink-0">
                              {item.card?.imageUrl ? (
                                <img
                                  src={item.card.imageUrl}
                                  alt={item.card.title || "Card"}
                                  className="w-full h-full object-cover"
                                />
                              ) : null}
                            </div>
                            <span className="font-semibold text-zinc-100 max-w-[200px] truncate">
                              {item.card?.title || item.cardId.slice(0, 8)}
                            </span>
                          </div>
                        </td>
                        <td className="p-4">
                          <div className="space-y-0.5">
                            <Link
                              href={`/collection/${encodeURIComponent(item.userId)}`}
                              target="_blank"
                              className="font-mono text-sky-300 hover:underline inline-flex items-center gap-1"
                            >
                              {formatPublicAlias(item.userId)}
                              <ExternalLink className="w-3 h-3" />
                            </Link>
                            <div className="text-[11px] text-zinc-400 truncate max-w-[200px]">
                              {item.user?.email || item.user?.name || "—"}
                            </div>
                          </div>
                        </td>
                        <td className="p-4">
                          <span
                            className={`px-2 py-0.5 rounded font-mono text-[11px] border ${
                              isSolana
                                ? "bg-purple-500/15 text-purple-300 border-purple-500/30"
                                : "bg-sky-500/15 text-sky-300 border-sky-500/30"
                            }`}
                          >
                            {item.paymentMethod}
                          </span>
                        </td>
                        <td className="p-4 font-mono whitespace-nowrap">
                          <div className="text-zinc-100 font-semibold">
                            ${Number(item.priceUsd || 0).toFixed(2)}
                          </div>
                          {isSolana && item.solAmount != null && (
                            <div className="text-[11px] text-zinc-400">
                              {Number(item.solAmount).toFixed(6)} SOL
                            </div>
                          )}
                        </td>
                        <td className="p-4 font-mono text-[11px] text-zinc-400 whitespace-nowrap">
                          {solscanUrl ? (
                            <a
                              href={solscanUrl}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-emerald-400 hover:underline"
                            >
                              {item.txSignature!.slice(0, 8)}...{item.txSignature!.slice(-6)}
                              <ExternalLink className="w-3 h-3" />
                            </a>
                          ) : hasTx ? (
                            <span title={item.txSignature || ""}>
                              {item.txSignature!.slice(0, 12)}...{item.txSignature!.slice(-6)}
                            </span>
                          ) : (
                            <span className="text-zinc-600">Legacy (no ref)</span>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
