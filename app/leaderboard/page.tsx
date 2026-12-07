"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSession } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import {
  Trophy,
  Target,
  TrendingUp,
  Info,
  ExternalLink,
  Crown,
} from "lucide-react";

interface LeaderboardUser {
  rank: number;
  userId: string;
  name: string;
  correctPredictions: number;
  losses: number;
  openPools: number;
  totalCards: number;
  accuracy: number | null;
  portfolioValue: number;
  totalScore: number;
}

type SortMode = "SCORE" | "ACCURACY" | "WINS";

export default function LeaderboardPage() {
  const { data: session } = useSession();
  const { publicKey } = useWallet();

  const [leaders, setLeaders] = useState<LeaderboardUser[]>([]);
  const [loading, setLoading] = useState(true);
  const [sortBy, setSortBy] = useState<SortMode>("SCORE");
  const [showRules, setShowRules] = useState(false);

  useEffect(() => {
    async function fetchLeaderboard() {
      try {
        const res = await fetch("/api/leaderboard");
        if (res.ok) {
          const data = await res.json();
          setLeaders(Array.isArray(data) ? data : []);
        }
      } catch (err) {
        console.error("Failed to load leaderboard:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchLeaderboard();
  }, []);

  const currentUserId =
    (session?.user as { id?: string } | undefined)?.id ||
    publicKey?.toBase58() ||
    null;

  const sortedLeaders = useMemo(() => {
    const copy = [...leaders];
    if (sortBy === "ACCURACY") {
      copy.sort((a, b) => {
        const accA = a.accuracy ?? -1;
        const accB = b.accuracy ?? -1;
        if (accB !== accA) return accB - accA;
        return b.correctPredictions - a.correctPredictions;
      });
    } else if (sortBy === "WINS") {
      copy.sort((a, b) => {
        if (b.correctPredictions !== a.correctPredictions) {
          return b.correctPredictions - a.correctPredictions;
        }
        return b.totalScore - a.totalScore;
      });
    }
    return copy.map((item, idx) => ({
      ...item,
      displayRank: idx + 1,
    }));
  }, [leaders, sortBy]);

  const currentUserEntry = useMemo(() => {
    if (!currentUserId) return null;
    return sortedLeaders.find((u) => u.userId === currentUserId) || null;
  }, [sortedLeaders, currentUserId]);

  return (
    <div className="min-h-screen bg-zinc-950 text-zinc-100 p-8">
      <main className="max-w-5xl mx-auto space-y-6">
        {/* Header */}
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 p-6 bg-zinc-900/40 border border-zinc-800 rounded-xl">
          <div>
            <div className="flex items-center gap-2.5">
              <Trophy className="w-6 h-6 text-amber-400" />
              <h1 className="text-2xl font-bold">Oracle Leaderboard</h1>
            </div>
            <p className="text-sm text-zinc-400 mt-1">
              Top predictors ranked by verified market theses, win rate, and portfolio performance.
            </p>
          </div>

          <button
            onClick={() => setShowRules((prev) => !prev)}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-zinc-900 border border-zinc-800 hover:border-zinc-700 text-xs font-mono text-zinc-300 transition cursor-pointer self-start md:self-auto"
          >
            <Info className="w-3.5 h-3.5 text-amber-400" />
            {showRules ? "Hide Scoring Rules" : "How Scoring Works"}
          </button>
        </div>

        {/* Collapsible Scoring Rules */}
        {showRules && (
          <div className="p-4 bg-zinc-900/60 border border-amber-500/30 rounded-xl text-xs text-zinc-300 grid grid-cols-1 md:grid-cols-3 gap-4 font-mono">
            <div className="space-y-1">
              <div className="text-amber-400 font-bold">1. Oracle Points (pts)</div>
              <p className="text-zinc-400">
                Sum of your current card market values plus <strong className="text-zinc-200">+350 pts</strong> bonus for every <strong className="text-emerald-400">RESOLVED_YES</strong> thesis.
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-emerald-400 font-bold">2. Market Impact</div>
              <p className="text-zinc-400">
                Verified theses increase card value by <strong className="text-emerald-400">+35%</strong>; failed theses decrease value by <strong className="text-rose-400">-35%</strong>.
              </p>
            </div>
            <div className="space-y-1">
              <div className="text-sky-400 font-bold">3. Accuracy %</div>
              <p className="text-zinc-400">
                Calculated only on resolved pools (<code className="text-zinc-200">Wins / (Wins + Losses)</code>). Open pools do not penalize win rate.
              </p>
            </div>
          </div>
        )}

        {/* Logged-in User Standing Banner */}
        {currentUserEntry && (
          <div className="p-4 bg-amber-500/10 border border-amber-500/30 rounded-xl flex flex-wrap items-center justify-between gap-4 font-mono text-xs">
            <div className="flex items-center gap-2.5">
              <Crown className="w-4 h-4 text-amber-400" />
              <span className="text-zinc-200">
                Your Standing: <strong className="text-amber-300">#{currentUserEntry.displayRank}</strong> ({currentUserEntry.name})
              </span>
            </div>
            <div className="flex items-center gap-5 text-zinc-300">
              <span>
                Record:{" "}
                <strong className="text-emerald-400">{currentUserEntry.correctPredictions}W</strong> /{" "}
                <strong className="text-rose-400">{currentUserEntry.losses}L</strong>
              </span>
              <span>
                Accuracy:{" "}
                <strong className="text-zinc-100">
                  {currentUserEntry.accuracy !== null ? `${currentUserEntry.accuracy}%` : "N/A"}
                </strong>
              </span>
              <span>
                Points: <strong className="text-amber-400">{currentUserEntry.totalScore.toLocaleString()} pts</strong>
              </span>
            </div>
          </div>
        )}

        {/* Sort Controls */}
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2">
            {(
              [
                { key: "SCORE", label: "Oracle Points", icon: TrendingUp },
                { key: "ACCURACY", label: "Accuracy %", icon: Target },
                { key: "WINS", label: "Most Wins", icon: Trophy },
              ] as const
            ).map((tab) => {
              const Icon = tab.icon;
              return (
                <button
                  key={tab.key}
                  onClick={() => setSortBy(tab.key)}
                  className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-mono transition cursor-pointer ${
                    sortBy === tab.key
                      ? "bg-amber-500/20 text-amber-300 border border-amber-500/40"
                      : "bg-zinc-900 text-zinc-400 border border-zinc-800 hover:text-zinc-200"
                  }`}
                >
                  <Icon className="w-3.5 h-3.5" />
                  {tab.label}
                </button>
              );
            })}
          </div>

          <span className="text-xs font-mono text-zinc-500">
            {sortedLeaders.length} active {sortedLeaders.length === 1 ? "predictor" : "predictors"}
          </span>
        </div>

        {/* Leaderboard Table */}
        <div className="bg-zinc-900/60 border border-zinc-800 rounded-xl overflow-hidden">
          <div className="p-4 border-b border-zinc-800 font-mono text-xs text-zinc-400 uppercase tracking-wider grid grid-cols-12 gap-3">
            <span className="col-span-1 text-center">Rank</span>
            <span className="col-span-4">Oracle / Predictor</span>
            <span className="col-span-3 text-center">Record (W / L)</span>
            <span className="col-span-2 text-center">Accuracy</span>
            <span className="col-span-2 text-right">Points</span>
          </div>

          {loading ? (
            <div className="p-8 text-center text-zinc-500 font-mono text-xs animate-pulse">
              Loading rankings...
            </div>
          ) : sortedLeaders.length === 0 ? (
            <div className="p-8 text-center text-zinc-500 font-mono text-xs">
              No active predictors yet. Acquire a card and submit a thesis to enter the leaderboard.
            </div>
          ) : (
            <div className="divide-y divide-zinc-800/60">
              {sortedLeaders.map((user) => {
                const isCurrentUser = currentUserId && user.userId === currentUserId;
                return (
                  <div
                    key={user.userId}
                    className={`p-4 grid grid-cols-12 gap-3 items-center font-mono text-sm transition hover:bg-zinc-900/80 ${
                      isCurrentUser ? "bg-amber-500/5" : ""
                    }`}
                  >
                    {/* Rank */}
                    <div className="col-span-1 flex items-center justify-center">
                      {user.displayRank === 1 ? (
                        <span className="w-7 h-7 bg-amber-500/20 text-amber-400 border border-amber-500/40 rounded-full flex items-center justify-center font-bold text-xs">
                          1
                        </span>
                      ) : user.displayRank === 2 ? (
                        <span className="w-7 h-7 bg-zinc-300/20 text-zinc-300 border border-zinc-300/40 rounded-full flex items-center justify-center font-bold text-xs">
                          2
                        </span>
                      ) : user.displayRank === 3 ? (
                        <span className="w-7 h-7 bg-amber-700/20 text-amber-600 border border-amber-700/40 rounded-full flex items-center justify-center font-bold text-xs">
                          3
                        </span>
                      ) : (
                        <span className="text-zinc-500 font-bold">{user.displayRank}</span>
                      )}
                    </div>

                    {/* Oracle / Predictor */}
                    <div className="col-span-4 flex items-center gap-3 min-w-0">
                      <div className="w-8 h-8 rounded-full bg-zinc-800 flex items-center justify-center text-xs font-bold text-amber-400 border border-zinc-700 shrink-0">
                        {user.name.slice(-2)}
                      </div>
                      <div className="min-w-0">
                        <Link
                          href={`/collection/${encodeURIComponent(user.userId)}`}
                          className="inline-flex items-center gap-1.5 text-zinc-200 hover:text-amber-400 font-medium truncate transition"
                        >
                          <span className="truncate">{user.name}</span>
                          <ExternalLink className="w-3 h-3 shrink-0 opacity-60" />
                        </Link>
                        <div className="text-[11px] text-zinc-500">
                          {user.totalCards} {user.totalCards === 1 ? "card" : "cards"}
                          {isCurrentUser && (
                            <span className="ml-2 px-1.5 py-0.2 bg-amber-500/20 text-amber-300 rounded text-[10px]">
                              YOU
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Record (W / L + Open) */}
                    <div className="col-span-3 text-center text-xs">
                      <span className="text-emerald-400 font-bold">{user.correctPredictions}W</span>
                      <span className="text-zinc-600 mx-1">/</span>
                      <span className="text-rose-400 font-bold">{user.losses}L</span>
                      {user.openPools > 0 && (
                        <span className="block text-[11px] text-zinc-500 mt-0.5">
                          {user.openPools} open
                        </span>
                      )}
                    </div>

                    {/* Accuracy */}
                    <div className="col-span-2 text-center">
                      {user.accuracy !== null ? (
                        <span
                          className={`px-2 py-0.5 rounded text-xs font-bold ${
                            user.accuracy >= 70
                              ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                              : user.accuracy >= 40
                              ? "bg-amber-500/15 text-amber-300 border border-amber-500/30"
                              : "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                          }`}
                        >
                          {user.accuracy}%
                        </span>
                      ) : (
                        <span className="text-xs text-zinc-500">—</span>
                      )}
                    </div>

                    {/* Points */}
                    <div className="col-span-2 text-right">
                      <div className="text-amber-400 font-bold">
                        {user.totalScore.toLocaleString()} pts
                      </div>
                      <div className="text-[11px] text-zinc-500">
                        ${user.portfolioValue.toLocaleString()} val
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </main>
    </div>
  );
}