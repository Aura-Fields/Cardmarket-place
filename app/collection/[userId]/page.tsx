"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  ArrowLeft,
  Trophy,
  TrendingUp,
  Target,
  Layers,
  UserPlus,
  UserCheck,
  Copy,
  Check,
} from "lucide-react";
import RatingStars from "@/components/RatingStars";
import InteractiveCardItem from "@/components/InteractiveCardItem";
import PredictionVotingBox from "@/components/PredictionVotingBox";

type CollectionFilter = "ALL" | "ACTIVE" | "RESOLVED";

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

export default function CollectionPage() {
  const params = useParams();
  const userId = params?.userId ? decodeURIComponent(params.userId as string) : "";
  const { data: session } = useSession();
  const { publicKey } = useWallet();

  const currentWalletUser = publicKey ? publicKey.toString() : "";
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id || "";
  const currentActorId = sessionUserId || currentWalletUser;

  const isOwner =
    (sessionUserId !== "" && sessionUserId.toLowerCase() === userId.toLowerCase()) ||
    (currentWalletUser !== "" && currentWalletUser.toLowerCase() === userId.toLowerCase());

  const [cards, setCards] = useState<any[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<CollectionFilter>("ALL");

  const [isFollowing, setIsFollowing] = useState(false);
  const [followersCount, setFollowersCount] = useState(0);
  const [followingCount, setFollowingCount] = useState(0);
  const [followLoading, setFollowLoading] = useState(false);
  const [copiedId, setCopiedId] = useState(false);

  async function handleCopyId() {
    if (!userId) return;
    try {
      await navigator.clipboard.writeText(userId);
      setCopiedId(true);
      setTimeout(() => setCopiedId(false), 2000);
    } catch {
      // Fallback silencioso
    }
  }

  useEffect(() => {
    async function fetchUserCollection() {
      if (!userId) return;
      try {
        setLoading(true);
        const res = await fetch(`/api/purchases/me?userId=${encodeURIComponent(userId)}`, {
          cache: "no-store",
        });

        if (res.ok) {
          const data = await res.json();
          const list = Array.isArray(data) ? data : data.purchases || [];

          const loadedCards = list.map((item: any) => {
            const rawCard = item.card || {};

            return {
              id: item.id || rawCard.id,
              title:
                item.cardTitle || rawCard.title || rawCard.name || item.title || "Untitled Card",
              imageUrl:
                item.cardImage ||
                item.cardImageUrl ||
                rawCard.imageUrl ||
                rawCard.image ||
                item.imageUrl ||
                item.image ||
                "",
              priceUsd: item.priceUsd ?? rawCard.priceUsd,
              paymentMethod: item.paymentMethod || "SOLANA",
              purchasedAt: item.purchasedAt || null,
              buyReason: item.buyReason || "",
              targetDate: item.targetDate || "",
              predictionPool: item.predictionPool || null,
            };
          });

          setCards(loadedCards);
        } else {
          setCards([]);
        }
      } catch (err) {
        console.error("Error loading user collection:", err);
        setCards([]);
      } finally {
        setLoading(false);
      }
    }

    fetchUserCollection();
  }, [userId]);

  useEffect(() => {
    if (!userId) return;

    async function fetchFollowStats() {
      try {
        const query = new URLSearchParams({ targetUserId: userId });
        if (currentActorId) {
          query.set("followerId", currentActorId);
        }

        const res = await fetch(`/api/follow?${query.toString()}`, { cache: "no-store" });
        if (res.ok) {
          const data = await res.json();
          setIsFollowing(Boolean(data.isFollowing));
          setFollowersCount(Number(data.followersCount ?? 0));
          setFollowingCount(Number(data.followingCount ?? 0));
        }
      } catch (err) {
        console.error("Error loading follow stats:", err);
      }
    }

    fetchFollowStats();
  }, [userId, currentActorId]);

  async function handleToggleFollow() {
    if (!userId || followLoading) return;

    if (!currentActorId) {
      alert("Connect a Solana wallet or sign in with Google to follow collectors.");
      return;
    }

    if (currentActorId.toLowerCase() === userId.toLowerCase()) {
      return;
    }

    try {
      setFollowLoading(true);
      const res = await fetch("/api/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followerId: currentActorId,
          followingId: userId,
        }),
      });

      if (res.ok) {
        const data = await res.json();
        setIsFollowing(Boolean(data.isFollowing));
        if (typeof data.followersCount === "number") {
          setFollowersCount(data.followersCount);
        }
      }
    } catch (err) {
      console.error("Error toggling follow:", err);
    } finally {
      setFollowLoading(false);
    }
  }

  const stats = useMemo(() => {
    let portfolioValue = 0;
    let wins = 0;
    let losses = 0;
    let openPools = 0;
    let cancelledPools = 0;

    cards.forEach((c) => {
      portfolioValue += Number(c.priceUsd ?? 0);
      const status = c.predictionPool?.status;
      if (status === "RESOLVED_YES") wins += 1;
      else if (status === "RESOLVED_NO") losses += 1;
      else if (status === "OPEN") openPools += 1;
      else if (status === "CANCELLED") cancelledPools += 1;
    });

    const resolvedTotal = wins + losses;
    const accuracy = resolvedTotal > 0 ? Math.round((wins / resolvedTotal) * 100) : null;

    return {
      totalCards: cards.length,
      portfolioValue: Number(portfolioValue.toFixed(2)),
      wins,
      losses,
      openPools,
      cancelledPools,
      resolvedTotal: resolvedTotal + cancelledPools,
      accuracy,
    };
  }, [cards]);

  const filteredCards = useMemo(() => {
    return cards.filter((c) => {
      const status = c.predictionPool?.status;
      if (filter === "ACTIVE") return status === "OPEN";
      if (filter === "RESOLVED") {
        return status === "RESOLVED_YES" || status === "RESOLVED_NO" || status === "CANCELLED";
      }
      return true;
    });
  }, [cards, filter]);

  const publicAlias = formatPublicAlias(userId);
  const shortId =
    userId.length > 14 ? `${userId.slice(0, 6)}...${userId.slice(-4)}` : userId;

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <main className="max-w-6xl mx-auto space-y-6">
        <div>
          <Link
            href="/leaderboard"
            className="inline-flex items-center gap-1.5 text-xs font-mono text-zinc-400 hover:text-amber-400 transition"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Oracle Leaderboard
          </Link>
        </div>

        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl">
          <div className="flex items-center gap-4">
            <div className="w-12 h-12 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-sm font-mono font-bold text-amber-400 shrink-0">
              {publicAlias.slice(-2)}
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h1 className="text-2xl font-bold">{publicAlias}</h1>
                {isOwner && (
                  <span className="text-[10px] bg-amber-500/20 text-amber-400 border border-amber-500/30 px-2 py-0.5 rounded-full font-mono">
                    Your Collection
                  </span>
                )}
                {userId && (
                  <button
                    type="button"
                    onClick={handleCopyId}
                    title={`Copy full collector ID: ${userId}`}
                    className="inline-flex items-center gap-1.5 text-[11px] font-mono px-2.5 py-1 rounded-md bg-zinc-900 hover:bg-zinc-800 border border-zinc-700/80 text-zinc-300 hover:text-amber-400 transition cursor-pointer"
                  >
                    {copiedId ? (
                      <>
                        <Check className="w-3 h-3 text-emerald-400" />
                        <span className="text-emerald-400">Copied!</span>
                      </>
                    ) : (
                      <>
                        <Copy className="w-3 h-3" />
                        <span>{shortId}</span>
                      </>
                    )}
                  </button>
                )}
              </div>
              <p className="text-xs text-zinc-400 font-mono mt-0.5">
                Verified Oracle Collector &amp; Artifact Vault
              </p>
              <div className="flex items-center gap-4 text-xs font-mono text-zinc-400 mt-2">
                <span>
                  <strong className="text-zinc-100">{followersCount}</strong> Followers
                </span>
                <span>
                  <strong className="text-zinc-100">{followingCount}</strong> Following
                </span>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            {!isOwner && (
              <button
                type="button"
                onClick={handleToggleFollow}
                disabled={followLoading}
                className={`px-4 py-2.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-2 transition cursor-pointer disabled:opacity-50 ${
                  isFollowing
                    ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-500/40"
                    : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                }`}
              >
                {isFollowing ? (
                  <>
                    <UserCheck className="w-4 h-4" />
                    Following
                  </>
                ) : (
                  <>
                    <UserPlus className="w-4 h-4" />
                    Follow
                  </>
                )}
              </button>
            )}

            <div className="bg-zinc-900 border border-zinc-800 rounded-lg p-3 flex flex-col items-start md:items-end">
              <span className="text-xs font-mono text-zinc-400 mb-1">Collection Rating</span>
              {userId && (
                <RatingStars targetUserId={userId} evaluatorId={currentActorId} />
              )}
            </div>
          </div>
        </div>

        {!loading && cards.length > 0 && (
          <div className="grid grid-cols-2 lg:grid-cols-4 gap-4 font-mono">
            <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Layers className="w-3.5 h-3.5 text-amber-400" />
                <span>Acquired Cards</span>
              </div>
              <div className="text-xl font-bold text-zinc-100 mt-1">{stats.totalCards}</div>
            </div>

            <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <TrendingUp className="w-3.5 h-3.5 text-emerald-400" />
                <span>Portfolio Value</span>
              </div>
              <div className="text-xl font-bold text-amber-400 mt-1">
                ${stats.portfolioValue.toLocaleString()}
              </div>
            </div>

            <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Trophy className="w-3.5 h-3.5 text-emerald-400" />
                <span>Oracle Record</span>
              </div>
              <div className="text-xl font-bold mt-1">
                <span className="text-emerald-400">{stats.wins}W</span>
                <span className="text-zinc-600 mx-1.5">/</span>
                <span className="text-rose-400">{stats.losses}L</span>
                {stats.openPools > 0 && (
                  <span className="text-xs text-zinc-500 font-normal ml-2">
                    ({stats.openPools} open)
                  </span>
                )}
              </div>
            </div>

            <div className="p-4 bg-zinc-900/50 border border-zinc-800 rounded-xl">
              <div className="flex items-center gap-1.5 text-xs text-zinc-400">
                <Target className="w-3.5 h-3.5 text-sky-400" />
                <span>Thesis Accuracy</span>
              </div>
              <div className="text-xl font-bold text-zinc-100 mt-1">
                {stats.accuracy !== null ? `${stats.accuracy}%` : "—"}
              </div>
            </div>
          </div>
        )}

        <div className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <h2 className="text-xl font-semibold">Acquired Cards</h2>

            {!loading && cards.length > 0 && (
              <div className="flex flex-wrap items-center gap-2 font-mono text-xs">
                {(
                  [
                    { key: "ALL", label: `All (${cards.length})` },
                    { key: "ACTIVE", label: `Active Pools (${stats.openPools})` },
                    { key: "RESOLVED", label: `Closed / Resolved (${stats.resolvedTotal})` },
                  ] as { key: CollectionFilter; label: string }[]
                ).map((tab) => (
                  <button
                    key={tab.key}
                    onClick={() => setFilter(tab.key)}
                    className={`px-3 py-1.5 rounded-lg transition cursor-pointer ${
                      filter === tab.key
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                        : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                    }`}
                  >
                    {tab.label}
                  </button>
                ))}
              </div>
            )}
          </div>

          {loading ? (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {[1, 2, 3].map((i) => (
                <div
                  key={i}
                  className="h-[430px] bg-zinc-900/50 border border-zinc-800 rounded-xl animate-pulse"
                />
              ))}
            </div>
          ) : !Array.isArray(cards) || cards.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900/20 border border-zinc-800 rounded-xl text-zinc-400">
              This collection does not have any cards yet.
            </div>
          ) : filteredCards.length === 0 ? (
            <div className="p-8 text-center bg-zinc-900/20 border border-zinc-800 rounded-xl text-zinc-400 font-mono text-xs">
              No cards match the selected filter.
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {filteredCards.map((card, index) => (
                <div key={card.id || index} className="space-y-3">
                  <InteractiveCardItem card={card} isOwner={isOwner} />

                  {card.predictionPool && (
                    <PredictionVotingBox
                      predictionPoolId={card.predictionPool.id}
                      status={card.predictionPool.status}
                      initialYesVotes={card.predictionPool.totalYes || 0}
                      initialNoVotes={card.predictionPool.totalNo || 0}
                      userExistingVote={card.predictionPool.userVote || null}
                      initialChangesUsed={card.predictionPool.userVoteChanges || 0}
                      resolutionDate={card.targetDate || null}
                    />
                  )}
                </div>
              ))}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}
