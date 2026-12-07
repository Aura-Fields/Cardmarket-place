# Cyber Card Marketplace

A Web3/Fiat crowdfunding card marketplace. Next.js 14 (App Router) + TypeScript,
Tailwind, PostgreSQL/Prisma, NextAuth (Google + Solana wallet sign-in), Stripe
and native Solana payments. Cyber-minimalist dark theme (Deep Carbon /
Obsidian backgrounds, Electric Amethyst accents).

## 1. Architecture

```
app/
  layout.tsx                      Root layout, dark theme + Solana wallet providers
  page.tsx                        Marketplace dashboard (grid + milestone bar)
  admin/page.tsx                  Admin dashboard (card CRUD + FAQ manager), gated by middleware.ts
  success/page.tsx                Post-purchase success screen (exact copy per spec)
  collection/page.tsx             "My collection" purchase history view
  api/
    auth/[...nextauth]/route.ts   NextAuth handler (Google OAuth + Solana wallet credentials)
    cards/route.ts                GET (public list) / POST (admin create)
    cards/[id]/route.ts           PATCH / DELETE (admin update, soft-delete)
    faq/route.ts                  GET (public) / POST (admin create)
    checkout/stripe/route.ts      Creates a Stripe Checkout Session
    checkout/solana/route.ts      Verifies on-chain tx, logs the purchase
    solana/convert/route.ts       ⭐ Live USD → SOL conversion (CoinGecko)
    purchases/me/route.ts         Current user's purchase history

components/
  CardGrid.tsx           9:16 portrait grid, glowing gradient borders
  CardDetail.tsx         Expanded card view: backdrop-blur, backspace button,
                         $1–$100,000 input, "Pay with Stripe" / "Pay with Solana"
  MilestoneBar.tsx       $100k min / $300k max crowdfunding progress
  PurchaseHistory.tsx    "Purchased / Price / Payment" history rows
  ShareButtons.tsx       Copy Link / Share on X / Share on Discord (price embedded)
  AdminCardForm.tsx      Create/edit cards with a live preview before submit
  FaqSection.tsx         Public FAQ display + admin "+" button to add Q&A/image blocks
  SolanaProviders.tsx    Wallet-adapter context (Phantom)

lib/
  prisma.ts     Prisma client singleton
  auth.ts       NextAuthOptions (Google + verified Solana signature login)
  solana.ts     convertUsdToSol() — the CoinGecko pricing utility

prisma/schema.prisma   Exact schema as specified (User, Card, PurchaseLog, FaqItem)
middleware.ts          Protects /admin/* behind an authenticated session
setup.sh               Ubuntu bootstrap: Node, Postgres, install, migrate, run
```

### Payment flow

- **Stripe**: `CardDetail` → `POST /api/checkout/stripe` → redirect to Stripe
  Checkout → on success, Stripe redirects to `/success`.
- **Solana**: `CardDetail` requests a fresh quote from `POST /api/solana/convert`,
  the wallet-adapter (in a parent component listening for the
  `solana-checkout-ready` event) prompts Phantom to sign and send the SOL
  transfer, then `POST /api/checkout/solana` verifies the signature on-chain
  before writing the `PurchaseLog` row.

## 2. The Solana/USD conversion route

`app/api/solana/convert/route.ts` is the one specifically requested: it
validates a `usdAmount` between $1–$100,000, calls CoinGecko's
`simple/price?ids=solana&vs_currencies=usd` endpoint with `cache: "no-store"`
(never a stale quote), and returns the exact SOL amount plus the price used,
so the checkout button and the on-chain transfer always agree.

## 3. Ubuntu setup & run commands

```bash
# One-shot bootstrap (installs Node 20, Postgres, deps, migrates, and starts dev server)
chmod +x setup.sh
./setup.sh
```

Or step-by-step:

```bash
# System dependencies
sudo apt update
sudo apt install -y postgresql postgresql-contrib
curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
sudo apt install -y nodejs

# Project dependencies
npm install

# Database
sudo -u postgres createuser cardmarket_user --pwprompt
sudo -u postgres createdb cardmarket -O cardmarket_user

# Environment
cp .env.example .env   # then fill in DATABASE_URL, Google/Stripe/Solana keys

# Prisma
npx prisma generate
npx prisma migrate dev --name init

# Dev server
npm run dev            # http://localhost:3000
```

## Notes / follow-ups before production

- `NEXT_PUBLIC_SOLANA_RPC_URL` should point at a paid RPC provider (Helius,
  QuickNode) for mainnet — the public `clusterApiUrl` endpoint rate-limits
  aggressively.
- Image uploads in `AdminCardForm` currently create a local object URL for
  preview only; wire the actual submit handler to your storage of choice
  (S3, Cloudinary, Vercel Blob) before going live.
- Add a Stripe webhook (`/api/webhooks/stripe`) to write the `PurchaseLog`
  row from the `checkout.session.completed` event server-side, rather than
  relying solely on the success redirect.
