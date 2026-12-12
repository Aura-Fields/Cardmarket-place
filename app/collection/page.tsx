"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import { Copy, Check, Layers, DollarSign, Sparkles } from "lucide-react";
import InteractiveCardItem from "@/components/InteractiveCardItem";

type FilterMode = "ALL" | "SOLANA" | "STRIPE" | "PREDICTED";
type SortMode = "NEWEST" | "OLDEST" | "VALUE_DESC";

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

function normalizeEntry(entry: any, index: number) {
  const rawCard = entry.card || {};
  const priceNum = Number(entry.priceUsd ?? rawCard.priceUsd ?? 0);
  const paymentMethod = String(
    entry.paymentMethod || rawCard.paymentMethod || "SOLANA"
  ).toUpperCase();
  const buyReason = String(entry.buyReason || "").trim();
  const targetDate = entry.targetDate || "";
  const hasPrediction = Boolean(buyReason || targetDate || entry.predictionPool);

  return {
    key: entry.id || rawCard.id || `entry-${index}`,
    purchasedAt: entry.purchasedAt || entry.createdAt || null,
    priceNum: Number.isFinite(priceNum) ? priceNum : 0,
    paymentMethod,
    hasPrediction,
    cardData: {
      id: entry.id || rawCard.id,
      title:
        entry.cardTitle || rawCard.title || entry.title || "Untitled Card",
      imageUrl:
        entry.cardImage ||
        rawCard.imageUrl ||
        entry.imageUrl ||
        entry.image ||
        "",
      priceUsd: entry.priceUsd ?? rawCard.priceUsd,
      paymentMethod,
      purchasedAt: entry.purchasedAt || null,
      buyReason,
      targetDate,
    },
  };
}

export default function MyCollectionPage() {
  const { data: session } = useSession();
  const { publicKey } = useWallet();

  const sessionUser = session?.user as
    | { id?: string; email?: string | null }
    | undefined;

  const currentWalletUser =
    sessionUser?.id ||
    sessionUser?.email ||
    (publicKey ? publicKey.toString() : "");

  const [entries, setEntries] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filterMode, setFilterMode] = useState<FilterMode>("ALL");
  const [sortMode, setSortMode] = useState<SortMode>("NEWEST");
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;

    async function fetchMyCollection() {
      if (!currentWalletUser) {
        setEntries([]);
        setLoading(false);
        return;
      }

      try {
        setLoading(true);
        const res = await fetch(
          `/api/purchases/me?userId=${encodeURIComponent(currentWalletUser)}`,
          { cache: "no-store" }
        );

        if (!active) return;

        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.purchases || [];
          setEntries(list);
        } else {
          setEntries([]);
        }
      } catch (err) {
        console.error("Error loading collection:", err);
        if (active) setEntries([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    fetchMyCollection();
    return () => {
      active = false;
    };
  }, [currentWalletUser]);

  const normalizedItems = useMemo(() => {
    const rawList = Array.isArray(entries) ? entries : [];
    return rawList.map((entry, idx) => normalizeEntry(entry, idx));
  }, [entries]);

  const summary = useMemo(() => {
    const totalCards = normalizedItems.length;
    const totalValue = normalizedItems.reduce(
      (acc, item) => acc + item.priceNum,
      0
    );
    const predictedCount = normalizedItems.filter(
      (item) => item.hasPrediction
    ).length;

    return {
      totalCards,
      totalValue,
      predictedCount,
    };
  }, [normalizedItems]);

  const visibleItems = useMemo(() => {
    const filtered = normalizedItems.filter((item) => {
      if (filterMode === "SOLANA") return item.paymentMethod === "SOLANA";
      if (filterMode === "STRIPE") return item.paymentMethod === "STRIPE";
      if (filterMode === "PREDICTED") return item.hasPrediction;
      return true;
    });

    const sorted = [...filtered];
    if (sortMode === "VALUE_DESC") {
      sorted.sort((a, b) => b.priceNum - a.priceNum);
    } else if (sortMode === "OLDEST") {
      sorted.sort((a, b) => {
        const ta = a.purchasedAt ? new Date(a.purchasedAt).getTime() : 0;
        const tb = b.purchasedAt ? new Date(b.purchasedAt).getTime() : 0;
        return ta - tb;
      });
    } else {
      sorted.sort((a, b) => {
        const ta = a.purchasedAt ? new Date(a.purchasedAt).getTime() : 0;
        const tb = b.purchasedAt ? new Date(b.purchasedAt).getTime() : 0;
        return tb - ta;
      });
    }

    return sorted;
  }, [normalizedItems, filterMode, sortMode]);

  async function handleCopyId() {
    if (!currentWalletUser) return;
    try {
      await navigator.clipboard.writeText(currentWalletUser);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Ignora caso o navegador bloqueie o clipboard
    }
  }

  const alias = formatPublicAlias(currentWalletUser);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <main className="max-w-6xl mx-auto space-y-8">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          <div>
            <h1 className="text-2xl font-bold mb-1">My Collection</h1>
            <div className="flex items-center gap-2 text-sm text-zinc-400 font-mono">
              <span className="text-amber-400 font-semibold">{alias}</span>
              <button
                type="button"
                onClick={handleCopyId}
                title="Copy full wallet/ID"
                className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs text-zinc-300 transition cursor-pointer"
              >
                {copied ? (
                  <>
                    <Check className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Copied</span>
                  </>
                ) : (
                  <>
                    <Copy className="w-3.5 h-3.5 text-zinc-400" />
                    <span>Copy ID</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          <div className="p-4 bg-zinc-900/40 border border-zinc-800 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase">
                Total Cards
              </p>
              <p className="text-xl font-bold text-zinc-100 mt-1">
                {summary.totalCards}
              </p>
            </div>
            <Layers className="w-5 h-5 text-amber-400" />
          </div>

          <div className="p-4 bg-zinc-900/40 border border-zinc-800 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase">
                Acquired Value
              </p>
              <p className="text-xl font-bold text-emerald-400 mt-1">
                ${summary.totalValue.toFixed(2)}
              </p>
            </div>
            <DollarSign className="w-5 h-5 text-emerald-400" />
          </div>

          <div className="p-4 bg-zinc-900/40 border border-zinc-800 rounded-xl flex items-center justify-between">
            <div>
              <p className="text-xs font-mono text-zinc-400 uppercase">
                With Predictions
              </p>
              <p className="text-xl font-bold text-amber-300 mt-1">
                {summary.predictedCount}
              </p>
            </div>
            <Sparkles className="w-5 h-5 text-amber-300" />
          </div>
        </div>

        <div>
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-5">
            <h2 className="text-lg font-semibold text-zinc-300">Your Cards</h2>

            <div className="flex flex-wrap items-center gap-2">
              {(
                [
                  { id: "ALL", label: "All" },
                  { id: "SOLANA", label: "Solana" },
                  { id: "STRIPE", label: "Stripe" },
                  { id: "PREDICTED", label: "Predicted" },
                ] as const
              ).map((tab) => {
                const activeTab = filterMode === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={() => setFilterMode(tab.id)}
                    className={`px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                      activeTab
                        ? "bg-amber-500 text-zinc-950 font-semibold"
                        : "bg-zinc-900/70 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                );
              })}

              <select
                value={sortMode}
                onChange={(e) => setSortMode(e.target.value as SortMode)}
                aria-label="Sort cards"
                className="bg-zinc-900/80 border border-zinc-800 rounded-lg px-2.5 py-1.5 text-xs font-mono text-zinc-300 outline-none focus:border-zinc-700 cursor-pointer"
              >
                <option value="NEWEST">Newest first</option>
                <option value="OLDEST">Oldest first</option>
                <option value="VALUE_DESC">Highest value</option>
              </select>
            </div>
          </div>

          {loading ? (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-[430px] bg-zinc-900/50 border border-zinc-800 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : visibleItems.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900/20 border border-zinc-800 rounded-xl text-zinc-400">
              {normalizedItems.length === 0
                ? "You do not own any cards in your collection yet."
                : "No cards match the selected filter."}
            </div>
          ) : (
            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-6">
              {visibleItems.map((item) => (
                <InteractiveCardItem
                  key={item.key}
                  card={item.cardData}
                  isOwner={true}
                />
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
