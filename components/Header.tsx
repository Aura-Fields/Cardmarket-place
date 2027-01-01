"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useSession, signIn, signOut } from "next-auth/react";
import { useWallet } from "@solana/wallet-adapter-react";
import { WalletMultiButton } from "@solana/wallet-adapter-react-ui";
import bs58 from "bs58";
import {
  Search,
  List,
  Trophy,
  ShieldAlert,
  LayoutDashboard,
  Bell,
} from "lucide-react";

interface NotificationItem {
  id: string;
  title: string;
  message: string;
  link?: string | null;
  isRead?: boolean;
  isNewDrop?: boolean;
  createdAt: string;
}

export function formatUsNotificationTime(isoDate: string) {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return "";

  const etTime = new Intl.DateTimeFormat("en-US", {
    timeZone: "America/New_York",
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(date);

  const localTime = new Intl.DateTimeFormat("en-US", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZoneName: "short",
  }).format(date);

  return etTime.endsWith(localTime.split(" ").pop() || "")
    ? etTime
    : `${etTime} (${localTime} your time)`;
}

const VERIFIED_WALLET_STORAGE_KEY = "oracle_verified_wallet";

export default function Header() {
  const { data: session, status } = useSession();
  const { publicKey, connected, signMessage, disconnect } = useWallet();
  const [mounted, setMounted] = useState(false);
  const [isLinkingWallet, setIsLinkingWallet] = useState(false);

  const router = useRouter();
  const [searchQuery, setSearchQuery] = useState("");
  const signingInFlightRef = useRef<string | null>(null);

  const [notifications, setNotifications] = useState<NotificationItem[]>([]);
  const [notifOpen, setNotifOpen] = useState(false);
  const notifContainerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    setMounted(true);
  }, []);

  useEffect(() => {
    if (!connected || !publicKey) {
      signingInFlightRef.current = null;
      if (typeof window !== "undefined") {
        window.sessionStorage.removeItem(VERIFIED_WALLET_STORAGE_KEY);
      }
    }
  }, [connected, publicKey]);

  const sessionUser = session?.user as
    | { id?: string; email?: string | null; walletAddress?: string | null }
    | undefined;

  useEffect(() => {
    if (!mounted || !connected || !publicKey || !signMessage) return;
    if (status === "loading") return;

    const walletAddress = publicKey.toBase58();

    if (sessionUser?.walletAddress === walletAddress) {
      if (typeof window !== "undefined") {
        window.sessionStorage.setItem(VERIFIED_WALLET_STORAGE_KEY, walletAddress);
      }
      return;
    }

    if (typeof window !== "undefined") {
      const alreadyVerified = window.sessionStorage.getItem(VERIFIED_WALLET_STORAGE_KEY);
      if (alreadyVerified === walletAddress) {
        return;
      }
    }

    if (signingInFlightRef.current === walletAddress) return;
    signingInFlightRef.current = walletAddress;

    let cancelled = false;

    async function linkWalletOnConnect() {
      setIsLinkingWallet(true);
      try {
        const messageText = `Sign in to Card Marketplace with wallet: ${walletAddress}`;
        const encodedMessage = new TextEncoder().encode(messageText);
        const signature = await signMessage!(encodedMessage);
        const signatureBase58 = bs58.encode(signature);

        if (cancelled) return;

        const res = await signIn("solana", {
          publicKey: walletAddress,
          signature: signatureBase58,
          message: messageText,
          currentEmail: sessionUser?.email || "",
          redirect: false,
        });

        if (res?.ok) {
          if (typeof window !== "undefined") {
            window.sessionStorage.setItem(VERIFIED_WALLET_STORAGE_KEY, walletAddress);
          }
          if (!cancelled) {
            router.refresh();
          }
        } else {
          signingInFlightRef.current = null;
        }
      } catch {
        signingInFlightRef.current = null;
        if (typeof window !== "undefined") {
          window.sessionStorage.removeItem(VERIFIED_WALLET_STORAGE_KEY);
        }
        if (!cancelled && disconnect) {
          disconnect().catch(() => {});
        }
      } finally {
        if (!cancelled) {
          setIsLinkingWallet(false);
        }
      }
    }

    linkWalletOnConnect();

    return () => {
      cancelled = true;
    };
  }, [
    mounted,
    connected,
    publicKey,
    signMessage,
    disconnect,
    status,
    sessionUser?.email,
    sessionUser?.walletAddress,
    router,
  ]);

  const currentUserId =
    sessionUser?.id ||
    sessionUser?.email ||
    (connected && publicKey ? publicKey.toBase58() : "");

  const loadNotifications = useCallback(async () => {
    try {
      const query = currentUserId
        ? `?userId=${encodeURIComponent(currentUserId)}`
        : "";
      const res = await fetch(`/api/notifications${query}`, {
        cache: "no-store",
      });
      if (res.ok) {
        const data = await res.json();
        setNotifications(
          Array.isArray(data.notifications) ? data.notifications : []
        );
      }
    } catch {
      // Silent on transient network fluctuation
    }
  }, [currentUserId]);

  useEffect(() => {
    if (!mounted) return;

    loadNotifications();

    const interval = setInterval(loadNotifications, 30000);
    const onFocus = () => loadNotifications();

    window.addEventListener("focus", onFocus);
    return () => {
      clearInterval(interval);
      window.removeEventListener("focus", onFocus);
    };
  }, [mounted, loadNotifications]);

  useEffect(() => {
    if (!notifOpen) return;

    function handleKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") setNotifOpen(false);
    }

    function handleClickOutside(e: MouseEvent) {
      if (
        notifContainerRef.current &&
        !notifContainerRef.current.contains(e.target as Node)
      ) {
        setNotifOpen(false);
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    document.addEventListener("mousedown", handleClickOutside);
    return () => {
      window.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("mousedown", handleClickOutside);
    };
  }, [notifOpen]);

  const unreadCount = notifications.filter((n) => !n.isRead).length;

  async function handleOpenNotifications() {
    const nextState = !notifOpen;
    setNotifOpen(nextState);

    if (nextState && unreadCount > 0 && currentUserId) {
      setNotifications((prev) => prev.map((n) => ({ ...n, isRead: true })));
      fetch("/api/notifications", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ userId: currentUserId }),
      }).catch(() => {});
    }
  }

  async function handleSearch(e: React.FormEvent) {
    e.preventDefault();
    const raw = searchQuery.trim();
    if (!raw) return;

    setSearchQuery("");

    if (raw.length >= 25 && !raw.includes(" ")) {
      router.push(`/collection/${encodeURIComponent(raw)}`);
      return;
    }

    try {
      const res = await fetch("/api/collectors", { cache: "no-store" });
      if (res.ok) {
        const list = await res.json();
        const normalized = raw
          .toLowerCase()
          .replace(/^collector\s*#?/, "")
          .replace(/^#/, "");

        const match = Array.isArray(list)
          ? list.find((c: any) => {
              const id = String(c.id || "").toLowerCase();
              const name = String(c.name || "").toLowerCase();
              return (
                id === raw.toLowerCase() ||
                name === raw.toLowerCase() ||
                (normalized.length > 0 && id.endsWith(normalized)) ||
                (normalized.length > 0 && name.endsWith(normalized))
              );
            })
          : null;

        if (match?.id) {
          router.push(`/collection/${encodeURIComponent(match.id)}`);
          return;
        }
      }
    } catch {
      // Fallback para navegação direta
    }

    router.push(`/collection/${encodeURIComponent(raw)}`);
  }

  async function handleSignOut() {
    signingInFlightRef.current = null;
    if (typeof window !== "undefined") {
      window.sessionStorage.removeItem(VERIFIED_WALLET_STORAGE_KEY);
    }
    await signOut();
  }

  const adminWallet = process.env.NEXT_PUBLIC_ADMIN_WALLET_ADDRESS;
  const adminEmail = process.env.NEXT_PUBLIC_ADMIN_EMAIL_ADDRESS;

  const isWalletAdmin = Boolean(
    connected &&
      publicKey &&
      adminWallet &&
      publicKey.toBase58() === adminWallet
  );
  const isEmailAdmin = Boolean(
    session?.user?.email &&
      adminEmail &&
      session.user.email.trim().toLowerCase() === adminEmail.trim().toLowerCase()
  );
  const isAdmin = isWalletAdmin || isEmailAdmin;

  return (
    <header className="border-b border-zinc-800 bg-zinc-950/50 backdrop-blur-md py-4 px-6 sticky top-0 z-50">
      <div className="max-w-6xl mx-auto flex items-center justify-between gap-4">
        <Link
          href="/"
          className="font-bold text-lg hover:text-zinc-300 transition shrink-0"
        >
          Card Marketplace
        </Link>

        <div className="flex items-center gap-2 flex-1 max-w-lg mx-4">
          <form onSubmit={handleSearch} className="relative w-full">
            <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-zinc-400" />
            <input
              type="text"
              placeholder="Search wallet, ID or Collector #..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full bg-zinc-900/80 border border-zinc-800 rounded-lg pl-9 pr-4 py-1.5 text-sm text-zinc-200 placeholder-zinc-500 focus:outline-none focus:border-zinc-700 transition"
            />
          </form>

          <Link
            href="/leaderboard"
            title="Oracle Leaderboard"
            className="p-2 text-zinc-400 hover:text-amber-400 hover:bg-zinc-900 border border-zinc-800/80 rounded-lg transition shrink-0"
          >
            <Trophy className="w-5 h-5" />
          </Link>

          <Link
            href="/collectors"
            title="Collector Directory"
            className="p-2 text-zinc-400 hover:text-zinc-200 hover:bg-zinc-900 border border-zinc-800/80 rounded-lg transition shrink-0"
          >
            <List className="w-5 h-5" />
          </Link>
        </div>

        <div className="flex items-center gap-3 shrink-0">
          <div className="relative" ref={notifContainerRef}>
            <button
              type="button"
              onClick={handleOpenNotifications}
              title="Notifications (US ET)"
              className="relative p-2 text-zinc-400 hover:text-amber-400 hover:bg-zinc-900 border border-zinc-800/80 rounded-lg transition cursor-pointer"
            >
              <Bell className="w-5 h-5" />
              {unreadCount > 0 && (
                <span className="absolute -top-1 -right-1 min-w-4 h-4 px-1 rounded-full bg-rose-500 ring-2 ring-zinc-950 text-white text-[10px] font-mono font-bold flex items-center justify-center">
                  {unreadCount > 9 ? "9+" : unreadCount}
                </span>
              )}
            </button>

            {notifOpen && (
              <div className="absolute right-0 mt-2 w-80 sm:w-96 bg-zinc-950 border border-zinc-800 rounded-xl shadow-2xl overflow-hidden z-50">
                <div className="px-4 py-3 border-b border-zinc-800 flex items-center justify-between">
                  <span className="text-xs font-mono font-bold text-zinc-200 uppercase">
                    Activity &amp; New Drops
                  </span>
                  <span className="text-[11px] font-mono text-zinc-500">
                    US Eastern (ET)
                  </span>
                </div>

                {notifications.length === 0 ? (
                  <div className="p-5 text-center text-xs font-mono text-zinc-500">
                    No recent updates or new card drops.
                  </div>
                ) : (
                  <div className="max-h-80 overflow-y-auto divide-y divide-zinc-800/70">
                    {notifications.map((item) => (
                      <Link
                        key={item.id}
                        href={item.link || "/"}
                        onClick={() => setNotifOpen(false)}
                        className={`block p-3.5 hover:bg-zinc-900/80 transition ${
                          !item.isRead ? "bg-amber-500/5" : ""
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <span className="text-xs font-semibold text-zinc-100">
                            {item.title}
                          </span>
                          {item.isNewDrop && (
                            <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 shrink-0">
                              NEW CARD
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-zinc-400 mt-1">
                          {item.message}
                        </p>
                        <p className="text-[11px] font-mono text-zinc-500 mt-1.5">
                          {formatUsNotificationTime(item.createdAt)}
                        </p>
                      </Link>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {(status === "authenticated" || connected) && (
            <Link
              href="/collection"
              className="text-sm font-medium text-zinc-300 hover:text-white transition hidden sm:inline-block"
            >
              My Collection
            </Link>
          )}

          {isAdmin && (
            <div className="flex items-center gap-2">
              <Link
                href="/admin"
                className="text-xs font-medium bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 py-2 px-3 rounded-md transition flex items-center gap-1.5"
              >
                <LayoutDashboard className="w-4 h-4 text-emerald-400" /> Admin
                Panel
              </Link>
              <Link
                href="/admin/predictions"
                className="text-xs font-medium bg-amber-500/10 border border-amber-500/30 hover:bg-amber-500/20 text-amber-400 py-2 px-3 rounded-md transition flex items-center gap-1.5"
              >
                <ShieldAlert className="w-4 h-4" /> Admin Pools
              </Link>
              <Link
                href="/admin/purchases"
                className="text-xs font-medium bg-zinc-900 border border-zinc-700 hover:bg-zinc-800 text-zinc-200 py-2 px-3 rounded-md transition flex items-center gap-1.5"
              >
                Logs
              </Link>
            </div>
          )}

          {status === "authenticated" ? (
            <div className="flex items-center gap-3">
              <span className="text-xs text-zinc-400 hidden lg:inline">
                {session.user?.email}
              </span>
              <button
                onClick={handleSignOut}
                className="text-xs font-semibold bg-zinc-900 hover:bg-zinc-800 border border-zinc-800 text-zinc-300 py-2 px-3 rounded transition"
              >
                Sign Out
              </button>
            </div>
          ) : (
            <button
              onClick={() => signIn("google")}
              className="text-xs font-semibold bg-zinc-100 hover:bg-zinc-200 text-zinc-950 py-2 px-3 rounded transition"
            >
              Sign in with Google
            </button>
          )}

          {!mounted ? (
            <div className="h-10 w-36 bg-zinc-800 animate-pulse rounded-md" />
          ) : (
            <div className="solana-button-wrapper flex items-center gap-2">
              {isLinkingWallet && (
                <span className="text-[11px] font-mono text-amber-400 hidden md:inline">
                  Confirming...
                </span>
              )}
              <WalletMultiButton />
            </div>
          )}
        </div>
      </div>
    </header>
  );
}
