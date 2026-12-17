"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  Users,
  UserPlus,
  UserCheck,
  Search,
  ExternalLink,
  Layers,
  Copy,
  Check,
} from "lucide-react";

interface CollectorItem {
  id: string;
  cardsCount: number;
  followersCount?: number;
  followingCount?: number;
  isFollowing?: boolean;
}

function formatPublicAlias(id?: string): string {
  if (!id) return "Collector #0000";
  const clean = id.replace(/[^a-zA-Z0-9]/g, "").toUpperCase();
  const suffix = clean.slice(-4) || "0000";
  return `Collector #${suffix}`;
}

export default function CollectorsPage() {
  const { data: session } = useSession();
  const { publicKey } = useWallet();

  const currentWalletUser = publicKey ? publicKey.toString() : "";
  const sessionUserId = (session?.user as { id?: string } | undefined)?.id || "";
  const currentActorId = sessionUserId || currentWalletUser;

  const [collectors, setCollectors] = useState<CollectorItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [search, setSearch] = useState("");
  const [pendingIds, setPendingIds] = useState<Record<string, boolean>>({});
  const [copiedId, setCopiedId] = useState<string | null>(null);

  async function handleCopyId(id: string) {
    if (!id) return;
    try {
      await navigator.clipboard.writeText(id);
      setCopiedId(id);
      setTimeout(() => {
        setCopiedId((prev) => (prev === id ? null : prev));
      }, 2000);
    } catch {
      // Fallback silencioso
    }
  }

  useEffect(() => {
    let active = true;

    async function loadCollectors() {
      try {
        setLoading(true);
        const query = currentActorId
          ? `?followerId=${encodeURIComponent(currentActorId)}`
          : "";
        const res = await fetch(`/api/collectors${query}`, { cache: "no-store" });
        if (!res.ok) {
          if (active) setCollectors([]);
          return;
        }

        const data = await res.json();
        const rawList: any[] = Array.isArray(data) ? data : data.collectors || [];

        const normalized: CollectorItem[] = rawList
          .map((item) => {
            const id = String(item.userId || item.id || "").trim();
            if (!id) return null;
            return {
              id,
              cardsCount: Number(
                item.cardsCount ?? item.cardCount ?? item._count?.purchases ?? 0
              ),
              followersCount:
                typeof item.followersCount === "number" ? item.followersCount : undefined,
              followingCount:
                typeof item.followingCount === "number" ? item.followingCount : undefined,
              isFollowing:
                typeof item.isFollowing === "boolean" ? item.isFollowing : undefined,
            };
          })
          .filter(Boolean) as CollectorItem[];

        if (!active) return;
        setCollectors(normalized);

        const enriched = await Promise.all(
          normalized.map(async (collector) => {
            try {
              const params = new URLSearchParams({ targetUserId: collector.id });
              if (currentActorId) {
                params.set("followerId", currentActorId);
              }
              const followRes = await fetch(`/api/follow?${params.toString()}`);
              if (!followRes.ok) return collector;
              const followData = await followRes.json();
              return {
                ...collector,
                isFollowing: Boolean(followData.isFollowing),
                followersCount: Number(followData.followersCount ?? 0),
                followingCount: Number(followData.followingCount ?? 0),
              };
            } catch {
              return collector;
            }
          })
        );

        if (active) {
          setCollectors(enriched);
        }
      } catch (err) {
        console.error("Error loading collectors:", err);
        if (active) setCollectors([]);
      } finally {
        if (active) setLoading(false);
      }
    }

    loadCollectors();
    return () => {
      active = false;
    };
  }, [currentActorId]);

  async function handleToggleFollow(targetId: string) {
    if (!targetId || pendingIds[targetId]) return;

    if (!currentActorId) {
      alert("Connect a Solana wallet or sign in with Google to follow collectors.");
      return;
    }

    if (currentActorId.toLowerCase() === targetId.toLowerCase()) {
      return;
    }

    const currentItem = collectors.find((c) => c.id === targetId);
    const prevFollowing = Boolean(currentItem?.isFollowing);
    const prevFollowersCount = Number(currentItem?.followersCount ?? 0);
    const nextFollowing = !prevFollowing;
    const nextFollowersCount = Math.max(
      0,
      prevFollowersCount + (nextFollowing ? 1 : -1)
    );

    setPendingIds((prev) => ({ ...prev, [targetId]: true }));
    setCollectors((prev) =>
      prev.map((c) =>
        c.id === targetId
          ? {
              ...c,
              isFollowing: nextFollowing,
              followersCount: nextFollowersCount,
            }
          : c
      )
    );

    try {
      const res = await fetch("/api/follow", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          followerId: currentActorId,
          followingId: targetId,
        }),
      });

      if (!res.ok) {
        setCollectors((prev) =>
          prev.map((c) =>
            c.id === targetId
              ? {
                  ...c,
                  isFollowing: prevFollowing,
                  followersCount: prevFollowersCount,
                }
              : c
          )
        );
        return;
      }

      const data = await res.json();
      setCollectors((prev) =>
        prev.map((c) =>
          c.id === targetId
            ? {
                ...c,
                isFollowing: Boolean(data.isFollowing),
                followersCount:
                  typeof data.followersCount === "number"
                    ? data.followersCount
                    : nextFollowersCount,
              }
            : c
        )
      );
    } catch (err) {
      console.error("Error toggling follow from collectors list:", err);
      setCollectors((prev) =>
        prev.map((c) =>
          c.id === targetId
            ? {
                ...c,
                isFollowing: prevFollowing,
                followersCount: prevFollowersCount,
              }
            : c
        )
      );
    } finally {
      setPendingIds((prev) => {
        const copy = { ...prev };
        delete copy[targetId];
        return copy;
      });
    }
  }

  const filteredCollectors = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return collectors;
    return collectors.filter((c) => {
      const alias = formatPublicAlias(c.id).toLowerCase();
      return alias.includes(q) || c.id.toLowerCase().includes(q);
    });
  }, [collectors, search]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <main className="max-w-6xl mx-auto space-y-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
          <div>
            <div className="flex items-center gap-2 text-amber-400 font-mono text-xs uppercase tracking-wider mb-1">
              <Users className="w-3.5 h-3.5" />
              <span>Oracle Directory</span>
            </div>
            <h1 className="text-2xl font-bold">Collectors</h1>
            <p className="text-sm text-zinc-400 mt-0.5">
              Explore collections and cards acquired by other platform users.
            </p>
          </div>

          <div className="relative w-full sm:w-64">
            <Search className="w-4 h-4 text-zinc-500 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search Collector #XXXX or ID..."
              className="w-full bg-zinc-900/70 border border-zinc-800 focus:border-amber-500/50 rounded-lg pl-9 pr-3 py-2 text-xs font-mono text-zinc-100 placeholder:text-zinc-500 outline-none transition"
            />
          </div>
        </div>

        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {[1, 2, 3].map((i) => (
              <div
                key={i}
                className="h-36 bg-zinc-900/40 border border-zinc-800 rounded-xl animate-pulse"
              />
            ))}
          </div>
        ) : filteredCollectors.length === 0 ? (
          <div className="p-8 text-center bg-zinc-900/30 border border-zinc-800 rounded-xl text-sm font-mono text-zinc-400">
            No collectors found.
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
            {filteredCollectors.map((collector) => {
              const alias = formatPublicAlias(collector.id);
              const shortId =
                collector.id.length > 14
                  ? `${collector.id.slice(0, 6)}...${collector.id.slice(-4)}`
                  : collector.id;
              const isSelf =
                currentActorId !== "" &&
                currentActorId.toLowerCase() === collector.id.toLowerCase();
              const isPending = Boolean(pendingIds[collector.id]);
              const isCopied = copiedId === collector.id;

              return (
                <div
                  key={collector.id}
                  className="p-5 bg-zinc-900/40 border border-zinc-800 hover:border-zinc-700 rounded-xl flex flex-col justify-between gap-4 transition"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="w-10 h-10 rounded-full bg-zinc-800 border border-zinc-700 flex items-center justify-center text-xs font-mono font-bold text-amber-400 shrink-0">
                        {alias.slice(-2)}
                      </div>
                      <div className="min-w-0">
                        <div className="flex items-center gap-2">
                          <Link
                            href={`/collection/${encodeURIComponent(collector.id)}`}
                            className="font-semibold text-zinc-100 hover:text-amber-400 transition truncate"
                          >
                            {alias}
                          </Link>
                          {isSelf && (
                            <span className="text-[10px] font-mono bg-amber-500/15 text-amber-300 border border-amber-500/30 px-1.5 py-0.5 rounded-full shrink-0">
                              You
                            </span>
                          )}
                        </div>
                        <button
                          type="button"
                          onClick={() => handleCopyId(collector.id)}
                          title={`Copy full collector ID: ${collector.id}`}
                          className="mt-1 inline-flex items-center gap-1.5 text-[11px] font-mono text-zinc-400 hover:text-amber-400 transition cursor-pointer"
                        >
                          {isCopied ? (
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
                      </div>
                    </div>

                    <div className="flex items-center gap-2 shrink-0">
                      {!isSelf && (
                        <button
                          type="button"
                          onClick={() => handleToggleFollow(collector.id)}
                          disabled={isPending}
                          className={`px-2.5 py-1.5 rounded-lg text-xs font-mono font-semibold flex items-center gap-1.5 transition cursor-pointer disabled:opacity-50 ${
                            collector.isFollowing
                              ? "bg-emerald-500/15 text-emerald-300 border border-emerald-500/40 hover:bg-rose-500/15 hover:text-rose-300 hover:border-rose-500/40"
                              : "bg-amber-500 text-zinc-950 hover:bg-amber-400"
                          }`}
                        >
                          {collector.isFollowing ? (
                            <>
                              <UserCheck className="w-3.5 h-3.5" />
                              Following
                            </>
                          ) : (
                            <>
                              <UserPlus className="w-3.5 h-3.5" />
                              Follow
                            </>
                          )}
                        </button>
                      )}

                      <Link
                        href={`/collection/${encodeURIComponent(collector.id)}`}
                        aria-label={`Open ${alias} collection`}
                        className="p-1.5 rounded-lg text-zinc-400 hover:text-amber-400 hover:bg-zinc-800/70 transition"
                      >
                        <ExternalLink className="w-4 h-4" />
                      </Link>
                    </div>
                  </div>

                  <div className="pt-3 border-t border-zinc-800/80 flex items-center justify-between text-xs font-mono">
                    <div className="flex items-center gap-3 text-zinc-400">
                      <span>
                        <strong className="text-zinc-100">
                          {collector.followersCount ?? 0}
                        </strong>{" "}
                        Followers
                      </span>
                      <span>
                        <strong className="text-zinc-100">
                          {collector.followingCount ?? 0}
                        </strong>{" "}
                        Following
                      </span>
                    </div>

                    <div className="flex items-center gap-1.5 text-zinc-300">
                      <Layers className="w-3.5 h-3.5 text-amber-400" />
                      <span>{collector.cardsCount}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}