"use client";

import { useState } from "react";
import { ThumbsUp, ThumbsDown, AlertTriangle, Lock } from "lucide-react";

const DEFAULT_MAX_CHANGES = 2;

interface PredictionVotingBoxProps {
  predictionPoolId: string;
  status?: string;
  initialYesVotes?: number;
  initialNoVotes?: number;
  userExistingVote?: "YES" | "NO" | null;
  initialChangesUsed?: number;
  maxChanges?: number;
  resolutionDate?: string | Date | null;
}

function isTodayOrPastResolutionDay(resolutionDate?: string | Date | null): boolean {
  if (!resolutionDate) return false;
  const target = new Date(resolutionDate);
  if (Number.isNaN(target.getTime())) return false;

  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/New_York",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });

  return formatter.format(new Date()) >= formatter.format(target);
}

export default function PredictionVotingBox({
  predictionPoolId,
  status = "OPEN",
  initialYesVotes = 0,
  initialNoVotes = 0,
  userExistingVote = null,
  initialChangesUsed = 0,
  maxChanges = DEFAULT_MAX_CHANGES,
  resolutionDate = null,
}: PredictionVotingBoxProps) {
  const [yesCount, setYesCount] = useState(initialYesVotes);
  const [noCount, setNoCount] = useState(initialNoVotes);
  const [myVote, setMyVote] = useState<"YES" | "NO" | null>(userExistingVote);
  const [changesUsed, setChangesUsed] = useState(initialChangesUsed);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const isClosed = status !== "OPEN";
  const isResolutionDay = isTodayOrPastResolutionDay(resolutionDate);
  const remainingChanges = Math.max(0, maxChanges - changesUsed);
  const hasVotedBefore = myVote !== null;
  const limitReached = hasVotedBefore && remainingChanges <= 0;

  const handleVote = async (voteType: "YES" | "NO") => {
    if (isClosed || loading || myVote === voteType) return;

    if (isResolutionDay) {
      setFeedbackError(
        "Vote changes are locked on the scheduled resolution day of this prediction pool."
      );
      return;
    }

    if (hasVotedBefore && remainingChanges <= 0) {
      setFeedbackError(
        `Limit reached: you have used all ${maxChanges} allowed vote changes for this card.`
      );
      return;
    }

    setLoading(true);
    setFeedbackError(null);

    const prevVote = myVote;
    const prevYes = yesCount;
    const prevNo = noCount;
    const prevChanges = changesUsed;

    if (voteType === "YES") {
      setYesCount((c) => c + 1);
      if (prevVote === "NO") setNoCount((c) => Math.max(0, c - 1));
    } else {
      setNoCount((c) => c + 1);
      if (prevVote === "YES") setYesCount((c) => Math.max(0, c - 1));
    }
    setMyVote(voteType);
    if (prevVote !== null) {
      setChangesUsed((c) => c + 1);
    }

    try {
      const res = await fetch("/api/predictions/vote", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ predictionPoolId, vote: voteType }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        throw new Error(data?.error || "Failed to vote");
      }

      if (data.userVote === "YES" || data.userVote === "NO") {
        setMyVote(data.userVote);
      }
      if (typeof data.changesUsed === "number") {
        setChangesUsed(data.changesUsed);
      }
      if (typeof data.totalYes === "number") {
        setYesCount(data.totalYes);
      }
      if (typeof data.totalNo === "number") {
        setNoCount(data.totalNo);
      }
    } catch (err: any) {
      setMyVote(prevVote);
      setYesCount(prevYes);
      setNoCount(prevNo);
      setChangesUsed(prevChanges);
      setFeedbackError(err?.message || "Error recording vote. Please try again.");
    } finally {
      setLoading(false);
    }
  };

  const totalVotes = yesCount + noCount;
  const yesPercentage = totalVotes > 0 ? Math.round((yesCount / totalVotes) * 100) : 50;

  return (
    <div className="bg-zinc-900 border border-zinc-800 rounded-xl p-4 space-y-3">
      <div className="flex items-center justify-between text-xs font-mono text-zinc-400">
        <span>Community Oracle Pool</span>
        {isClosed ? (
          <span
            className={`px-2 py-0.5 rounded font-semibold ${
              status === "RESOLVED_YES"
                ? "bg-emerald-500/15 text-emerald-400 border border-emerald-500/30"
                : status === "RESOLVED_NO"
                ? "bg-rose-500/15 text-rose-400 border border-rose-500/30"
                : "bg-zinc-800 text-zinc-300 border border-zinc-700"
            }`}
          >
            {status === "RESOLVED_YES"
              ? "Resolved: YES"
              : status === "RESOLVED_NO"
              ? "Resolved: NO"
              : "Pool Cancelled"}
          </span>
        ) : (
          <span className="text-amber-400">{totalVotes} Votes</span>
        )}
      </div>

      <div className="w-full bg-zinc-950 h-2 rounded-full overflow-hidden flex border border-zinc-800">
        <div
          className="bg-emerald-500 transition-all duration-300"
          style={{ width: `${yesPercentage}%` }}
        />
        <div
          className="bg-rose-500 transition-all duration-300"
          style={{ width: `${100 - yesPercentage}%` }}
        />
      </div>

      <div className="grid grid-cols-2 gap-2">
        <button
          type="button"
          onClick={() => handleVote("YES")}
          disabled={isClosed || loading || myVote === "YES" || isResolutionDay || limitReached}
          className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border disabled:opacity-50 disabled:cursor-not-allowed ${
            myVote === "YES"
              ? "bg-emerald-500/20 text-emerald-400 border-emerald-500/50"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
          }`}
        >
          <ThumbsUp className="w-3.5 h-3.5" /> Yes ({yesCount})
        </button>

        <button
          type="button"
          onClick={() => handleVote("NO")}
          disabled={isClosed || loading || myVote === "NO" || isResolutionDay || limitReached}
          className={`flex items-center justify-center gap-2 py-2 px-3 rounded-lg text-xs font-semibold transition border disabled:opacity-50 disabled:cursor-not-allowed ${
            myVote === "NO"
              ? "bg-rose-500/20 text-rose-400 border-rose-500/50"
              : "bg-zinc-950 text-zinc-300 border-zinc-800 hover:bg-zinc-800"
          }`}
        >
          <ThumbsDown className="w-3.5 h-3.5" /> No ({noCount})
        </button>
      </div>

      <div className="text-[11px] font-mono text-zinc-400 pt-1 border-t border-zinc-800/80 space-y-1">
        {isClosed ? (
          <p className="text-zinc-400 flex items-center gap-1.5">
            <Lock className="w-3.5 h-3.5 shrink-0 text-zinc-500" />
            <span>
              Voting closed ({totalVotes} total votes).
              {myVote ? ` Your final vote: ${myVote}.` : ""}
            </span>
          </p>
        ) : isResolutionDay ? (
          <p className="text-amber-300 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>
              Resolution day: vote changes are locked on the scheduled pool date.
            </span>
          </p>
        ) : (
          <p>
            Allowed changes: up to <strong className="text-zinc-200">{maxChanges}</strong>{" "}
            {maxChanges === 1 ? "change" : "changes"} per vote on this card (
            <strong className="text-amber-400">{remainingChanges}</strong> left).
          </p>
        )}

        {feedbackError && (
          <p className="text-rose-400 flex items-center gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{feedbackError}</span>
          </p>
        )}
      </div>
    </div>
  );
}