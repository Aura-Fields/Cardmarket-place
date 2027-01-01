"use client";

import { useEffect, useMemo, useState } from "react";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  ShieldAlert,
  CheckCircle2,
  XCircle,
  Ban,
  Clock,
  AlertTriangle,
  Calendar,
  Search,
  Users,
  ExternalLink,
  FileText,
  X,
} from "lucide-react";

type FilterTab = "ALL" | "READY" | "UPCOMING" | "RESOLVED";

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

function getTargetDateStatus(targetDateStr?: string | null) {
  if (!targetDateStr) {
    return {
      hasDate: false,
      isOverdue: false,
      isToday: false,
      diffDays: Number.POSITIVE_INFINITY,
      label: "No target date",
      badgeClass: "bg-zinc-800 text-zinc-400 border border-zinc-700",
    };
  }

  const parsed = new Date(`${targetDateStr}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) {
    return {
      hasDate: false,
      isOverdue: false,
      isToday: false,
      diffDays: Number.POSITIVE_INFINITY,
      label: targetDateStr,
      badgeClass: "bg-zinc-800 text-zinc-400 border border-zinc-700",
    };
  }

  const now = new Date();
  const todayStart = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  const targetStart = new Date(parsed.getFullYear(), parsed.getMonth(), parsed.getDate());

  const diffMs = targetStart.getTime() - todayStart.getTime();
  const diffDays = Math.round(diffMs / (1000 * 60 * 60 * 24));

  if (diffDays < 0) {
    const overdueDays = Math.abs(diffDays);
    return {
      hasDate: true,
      isOverdue: true,
      isToday: false,
      diffDays,
      label: `Overdue (${overdueDays}d ago)`,
      badgeClass: "bg-rose-500/20 text-rose-300 border border-rose-500/40",
    };
  }

  if (diffDays === 0) {
    return {
      hasDate: true,
      isOverdue: false,
      isToday: true,
      diffDays: 0,
      label: "Due Today",
      badgeClass: "bg-amber-500/20 text-amber-300 border border-amber-500/40",
    };
  }

  return {
    hasDate: true,
    isOverdue: false,
    isToday: false,
    diffDays,
    label: `In ${diffDays}d`,
    badgeClass: "bg-sky-500/15 text-sky-300 border border-sky-500/30",
  };
}

export default function AdminPredictionsPage() {
  const { data: session, status } = useSession();
  const { publicKey, connected } = useWallet();
  const router = useRouter();

  const [pools, setPools] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [resolvingId, setResolvingId] = useState<string | null>(null);
  const [filter, setFilter] = useState<FilterTab>("ALL");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedPool, setSelectedPool] = useState<any | null>(null);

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

  const fetchPools = async () => {
    try {
      setLoading(true);
      const headers: Record<string, string> = {};
      if (publicKey) {
        headers["x-wallet-address"] = publicKey.toBase58();
      }

      const res = await fetch("/api/admin/predictions", { headers });
      if (res.ok) {
        const data = await res.json();
        setPools(Array.isArray(data) ? data : []);
      }
    } catch (err) {
      console.error("Failed to load admin pools:", err);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchPools();
  }, [publicKey]);

  const handleResolve = async (
    predictionPoolId: string,
    outcome: "YES" | "NO",
    isEarly: boolean,
    targetDate?: string
  ) => {
    const baseMessage = `Are you sure you want to resolve this pool as ${outcome}?`;
    const confirmMessage = isEarly
      ? `WARNING: Target date (${targetDate}) has NOT arrived yet.\n\n${baseMessage}`
      : baseMessage;

    if (!confirm(confirmMessage)) return;

    try {
      setResolvingId(predictionPoolId);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (publicKey) {
        headers["x-wallet-address"] = publicKey.toBase58();
      }

      const res = await fetch("/api/admin/predictions/resolve", {
        method: "POST",
        headers,
        body: JSON.stringify({ predictionPoolId, outcome }),
      });

      if (res.ok) {
        alert(`Pool successfully resolved as ${outcome}!`);
        fetchPools();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || "Failed to resolve pool.");
      }
    } catch (err) {
      console.error("Error resolving pool:", err);
    } finally {
      setResolvingId(null);
    }
  };

  const handleCancel = async (predictionPoolId: string) => {
    const confirmMessage =
      "Are you sure you want to CANCEL this prediction pool?\n\nThe card price will remain unchanged and the pool will be closed without a win or loss.";

    if (!confirm(confirmMessage)) return;

    try {
      setResolvingId(predictionPoolId);
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (publicKey) {
        headers["x-wallet-address"] = publicKey.toBase58();
      }

      const res = await fetch("/api/admin/predictions/cancel", {
        method: "POST",
        headers,
        body: JSON.stringify({ predictionPoolId }),
      });

      if (res.ok) {
        alert("Prediction pool cancelled.");
        fetchPools();
      } else {
        const errData = await res.json().catch(() => ({}));
        alert(errData.error || "Failed to cancel pool.");
      }
    } catch (err) {
      console.error("Error cancelling pool:", err);
    } finally {
      setResolvingId(null);
    }
  };

  const enrichedPools = useMemo(() => {
    return pools
      .map((pool) => {
        const purchase = pool.purchase || {};
        const dateInfo = getTargetDateStatus(purchase.targetDate);
        const isReady = pool.status === "OPEN" && (dateInfo.isOverdue || dateInfo.isToday);
        const isUpcoming = pool.status === "OPEN" && !isReady;
        return {
          ...pool,
          dateInfo,
          isReady,
          isUpcoming,
        };
      })
      .sort((a, b) => {
        if (a.status === "OPEN" && b.status !== "OPEN") return -1;
        if (a.status !== "OPEN" && b.status === "OPEN") return 1;
        return a.dateInfo.diffDays - b.dateInfo.diffDays;
      });
  }, [pools]);

  const counts = useMemo(() => {
    const ready = enrichedPools.filter((p) => p.isReady).length;
    const upcoming = enrichedPools.filter((p) => p.isUpcoming).length;
    const resolved = enrichedPools.filter((p) => p.status !== "OPEN").length;
    return {
      all: enrichedPools.length,
      ready,
      upcoming,
      resolved,
    };
  }, [enrichedPools]);

  const filteredPools = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return enrichedPools.filter((pool) => {
      if (filter === "READY" && !pool.isReady) return false;
      if (filter === "UPCOMING" && !pool.isUpcoming) return false;
      if (filter === "RESOLVED" && pool.status === "OPEN") return false;

      if (!q) return true;
      const purchase = pool.purchase || {};
      const card = purchase.card || {};
      const title = (card.title || purchase.cardTitle || "").toLowerCase();
      const reason = (purchase.buyReason || "").toLowerCase();
      const desc = (card.description || "").toLowerCase();
      const id = (pool.id || "").toLowerCase();
      return title.includes(q) || reason.includes(q) || desc.includes(q) || id.includes(q);
    });
  }, [enrichedPools, filter, searchQuery]);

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
            <ShieldAlert className="w-6 h-6 text-amber-400 shrink-0" />
            <div>
              <h1 className="text-2xl font-bold">Admin Prediction Pools</h1>
              <p className="text-sm text-zinc-400">
                Manage, evaluate and resolve community oracle theses by target date.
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
              href="/admin/purchases"
              className="px-3 py-2 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 transition"
            >
              Purchase Logs
            </Link>
            <div className="px-3 py-2 rounded-lg bg-rose-500/10 border border-rose-500/30 text-rose-300">
              Ready: <strong>{counts.ready}</strong>
            </div>
            <div className="px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 text-zinc-300">
              Future Open: <strong>{counts.upcoming}</strong>
            </div>
          </div>
        </div>

        {/* Filters & Search */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex flex-wrap items-center gap-2">
            {(
              [
                { key: "ALL", label: `All (${counts.all})` },
                { key: "READY", label: `Ready / Overdue (${counts.ready})` },
                { key: "UPCOMING", label: `Future Open (${counts.upcoming})` },
                { key: "RESOLVED", label: `Closed / Resolved (${counts.resolved})` },
              ] as { key: FilterTab; label: string }[]
            ).map((tab) => (
              <button
                key={tab.key}
                onClick={() => setFilter(tab.key)}
                className={`px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                  filter === tab.key
                    ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                    : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-3.5 h-3.5 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search title, thesis or ID..."
              className="w-full pl-8 pr-3 py-1.5 rounded-lg bg-zinc-900 border border-zinc-800 text-xs text-zinc-200 placeholder:text-zinc-500 focus:outline-none focus:border-zinc-700"
            />
          </div>
        </div>

        {/* Pools List */}
        <div className="bg-zinc-900/40 border border-zinc-800 rounded-xl overflow-hidden">
          {loading ? (
            <div className="p-8 text-center font-mono text-xs text-zinc-500 animate-pulse">
              Loading prediction pools...
            </div>
          ) : filteredPools.length === 0 ? (
            <div className="p-8 text-center font-mono text-xs text-zinc-500">
              No prediction pools match the current filter.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800">
              {filteredPools.map((pool) => {
                const purchase = pool.purchase || {};
                const card = purchase.card || {};
                const cardImage = card.imageUrl || card.image || purchase.cardImage;
                const ownerId = purchase.userId || purchase.user?.id;

                const totalYes = Number(pool.totalYes || 0);
                const totalNo = Number(pool.totalNo || 0);
                const totalVotes = totalYes + totalNo;
                const yesPct = totalVotes > 0 ? Math.round((totalYes / totalVotes) * 100) : 0;

                const isEarlyResolution =
                  pool.status === "OPEN" &&
                  pool.dateInfo.hasDate &&
                  !pool.dateInfo.isOverdue &&
                  !pool.dateInfo.isToday;

                return (
                  <div
                    key={pool.id}
                    className={`p-6 flex flex-col lg:flex-row lg:items-center justify-between gap-6 transition ${
                      pool.isReady ? "bg-rose-950/10" : ""
                    }`}
                  >
                    <div className="flex items-start gap-4 flex-1">
                      {/* Card Thumbnail */}
                      <button
                        type="button"
                        onClick={() => setSelectedPool(pool)}
                        title="View full card description"
                        className="w-14 h-20 rounded-lg bg-zinc-900 border border-zinc-800 overflow-hidden shrink-0 hover:border-amber-500/50 transition cursor-pointer"
                      >
                        {cardImage ? (
                          <img
                            src={cardImage}
                            alt={card.title || "Card"}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center text-[10px] font-mono text-zinc-600">
                            No img
                          </div>
                        )}
                      </button>

                      <div className="space-y-2.5 flex-1 min-w-0">
                        {/* Badges */}
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-xs font-mono bg-zinc-800 text-zinc-300 px-2 py-0.5 rounded">
                            Pool ID: {pool.id.slice(0, 8)}...
                          </span>

                          <span
                            className={`text-xs font-mono px-2 py-0.5 rounded ${
                              pool.status === "OPEN"
                                ? "bg-amber-500/20 text-amber-400 border border-amber-500/30"
                                : pool.status === "RESOLVED_YES"
                                ? "bg-emerald-500/20 text-emerald-400 border border-emerald-500/30"
                                : pool.status === "CANCELLED"
                                ? "bg-zinc-700/40 text-zinc-300 border border-zinc-600/50"
                                : "bg-rose-500/20 text-rose-400 border border-rose-500/30"
                            }`}
                          >
                            {pool.status}
                          </span>

                          {pool.status === "OPEN" && (
                            <span
                              className={`inline-flex items-center gap-1 text-xs font-mono px-2 py-0.5 rounded ${pool.dateInfo.badgeClass}`}
                            >
                              {pool.isReady ? (
                                <AlertTriangle className="w-3 h-3" />
                              ) : (
                                <Calendar className="w-3 h-3" />
                              )}
                              {pool.dateInfo.label}
                            </span>
                          )}
                        </div>

                        {/* Title (clickable for full description) & quick actions */}
                        <div className="flex flex-wrap items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setSelectedPool(pool)}
                            className="font-bold text-base text-zinc-100 hover:text-amber-300 transition text-left cursor-pointer"
                          >
                            {card.title || purchase.cardTitle || "Custom Card"}
                          </button>

                          <button
                            type="button"
                            onClick={() => setSelectedPool(pool)}
                            className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-800 hover:bg-zinc-700 text-zinc-300 border border-zinc-700 transition cursor-pointer"
                          >
                            <FileText className="w-3 h-3" />
                            Full Description
                          </button>

                          {ownerId && (
                            <a
                              href={`/collection/${encodeURIComponent(ownerId)}`}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="inline-flex items-center gap-1 text-[11px] font-mono px-2 py-0.5 rounded bg-zinc-900 hover:bg-zinc-800 text-sky-300 border border-zinc-700 transition"
                            >
                              <ExternalLink className="w-3 h-3" />
                              Collection
                            </a>
                          )}
                        </div>

                        <button
                          type="button"
                          onClick={() => setSelectedPool(pool)}
                          className="w-full text-left text-xs text-zinc-400 italic bg-zinc-950 p-2.5 rounded border border-zinc-800/80 hover:border-amber-500/40 transition cursor-pointer"
                        >
                          &quot;{purchase.buyReason || "No thesis provided"}&quot;
                        </button>

                        {/* Metadata */}
                        <div className="flex flex-wrap items-center gap-x-5 gap-y-1.5 text-xs font-mono text-zinc-400">
                          <span>Owner: {formatPublicAlias(ownerId)}</span>
                          <span>
                            Target Date:{" "}
                            <strong className="text-zinc-200">
                              {purchase.targetDate || "N/A"}
                            </strong>
                          </span>
                          <span>
                            Stake Value:{" "}
                            <strong className="text-zinc-200">
                              ${purchase.priceUsd ?? 0}
                            </strong>
                          </span>
                          <span className="inline-flex items-center gap-1">
                            <Users className="w-3.5 h-3.5 text-zinc-500" />
                            Votes:{" "}
                            <strong className="text-emerald-400">{totalYes} YES</strong> /{" "}
                            <strong className="text-rose-400">{totalNo} NO</strong>
                            {totalVotes > 0 && ` (${yesPct}% YES)`}
                          </span>
                        </div>
                      </div>
                    </div>

                    {/* Action Buttons */}
                    <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                      {pool.status === "OPEN" ? (
                        <>
                          <button
                            onClick={() =>
                              handleResolve(
                                pool.id,
                                "YES",
                                isEarlyResolution,
                                purchase.targetDate
                              )
                            }
                            disabled={resolvingId === pool.id}
                            className="flex items-center gap-1.5 py-2 px-3.5 bg-emerald-600 hover:bg-emerald-500 text-white rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-4 h-4" /> Resolve YES (+35%)
                          </button>
                          <button
                            onClick={() =>
                              handleResolve(
                                pool.id,
                                "NO",
                                isEarlyResolution,
                                purchase.targetDate
                              )
                            }
                            disabled={resolvingId === pool.id}
                            className="flex items-center gap-1.5 py-2 px-3.5 bg-rose-600 hover:bg-rose-500 text-white rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <XCircle className="w-4 h-4" /> Resolve NO (-35%)
                          </button>
                          <button
                            onClick={() => handleCancel(pool.id)}
                            disabled={resolvingId === pool.id}
                            className="flex items-center gap-1.5 py-2 px-3.5 bg-zinc-800 hover:bg-zinc-700 text-zinc-200 border border-zinc-700 rounded-lg text-xs font-semibold transition cursor-pointer disabled:opacity-50"
                          >
                            <Ban className="w-3.5 h-3.5" /> Cancel
                          </button>
                        </>
                      ) : (
                        <div className="text-xs font-mono text-zinc-400 flex items-center gap-1.5 bg-zinc-950 px-3 py-2 rounded border border-zinc-800">
                          <Clock className="w-3.5 h-3.5 text-amber-400" />
                          <span>
                            {pool.status === "CANCELLED"
                              ? "Cancelled (No Price Change)"
                              : `Resolved ${
                                  pool.resolvedAt
                                    ? new Date(pool.resolvedAt).toLocaleDateString()
                                    : "& Market Updated"
                                }`}
                          </span>
                        </div>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>

      {/* Full Description Modal */}
      {selectedPool && (() => {
        const purchase = selectedPool.purchase || {};
        const card = purchase.card || {};
        const cardImage = card.imageUrl || card.image || purchase.cardImage;
        const ownerId = purchase.userId || purchase.user?.id;

        return (
          <div
            className="fixed inset-0 z-50 bg-black/75 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setSelectedPool(null)}
          >
            <div
              className="w-full max-w-2xl bg-zinc-900 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden"
              onClick={(e) => e.stopPropagation()}
            >
              <div className="flex items-center justify-between px-6 py-4 border-b border-zinc-800">
                <h2 className="text-lg font-bold text-zinc-100 pr-4">
                  {card.title || purchase.cardTitle || "Custom Card"}
                </h2>
                <button
                  type="button"
                  onClick={() => setSelectedPool(null)}
                  className="p-1.5 rounded-lg text-zinc-400 hover:text-zinc-100 hover:bg-zinc-800 transition cursor-pointer"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>

              <div className="p-6 space-y-5 max-h-[75vh] overflow-y-auto">
                <div className="flex flex-col sm:flex-row gap-5">
                  <div className="w-28 h-40 rounded-lg bg-zinc-950 border border-zinc-800 overflow-hidden shrink-0">
                    {cardImage ? (
                      <img
                        src={cardImage}
                        alt={card.title || "Card"}
                        className="w-full h-full object-cover"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-xs font-mono text-zinc-600">
                        No img
                      </div>
                    )}
                  </div>

                  <div className="space-y-3 flex-1 min-w-0">
                    <div>
                      <div className="text-[11px] font-mono uppercase text-zinc-500 mb-1">
                        Full Card Description
                      </div>
                      <p className="text-sm text-zinc-200 whitespace-pre-wrap leading-relaxed bg-zinc-950 p-3 rounded-lg border border-zinc-800">
                        {card.description || "No card description registered."}
                      </p>
                    </div>

                    <div>
                      <div className="text-[11px] font-mono uppercase text-zinc-500 mb-1">
                        Collector Prediction Thesis
                      </div>
                      <p className="text-sm text-amber-200/90 italic whitespace-pre-wrap bg-zinc-950 p-3 rounded-lg border border-zinc-800">
                        &quot;{purchase.buyReason || "No thesis provided"}&quot;
                      </p>
                    </div>
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3 pt-4 border-t border-zinc-800 text-xs font-mono text-zinc-400">
                  <div className="flex flex-wrap gap-4">
                    <span>Owner: {formatPublicAlias(ownerId)}</span>
                    <span>Target Date: {purchase.targetDate || "N/A"}</span>
                    <span>Stake: ${purchase.priceUsd ?? 0}</span>
                  </div>

                  {ownerId && (
                    <a
                      href={`/collection/${encodeURIComponent(ownerId)}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-sky-500/15 hover:bg-sky-500/25 text-sky-300 border border-sky-500/30 transition"
                    >
                      <ExternalLink className="w-3.5 h-3.5" />
                      Open Collector Page
                    </a>
                  )}
                </div>
              </div>
            </div>
          </div>
        );
      })()}
    </div>
  );
}
