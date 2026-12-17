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
    const accuracy = resolvedTotal > 0 ? Math.round((wins / resolvedTotal) * 100) : null