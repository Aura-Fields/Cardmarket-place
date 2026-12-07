#!/usr/bin/env bash
# setup.sh — bootstraps the Cyber Card Marketplace on Ubuntu Linux
set -euo pipefail

echo "==> 1. System packages (Node.js 20 LTS + PostgreSQL)"
sudo apt update
sudo apt install -y curl ca-certificates gnupg postgresql postgresql-contrib

if ! command -v node >/dev/null 2>&1; then
  curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
  sudo apt install -y nodejs
fi

echo "==> 2. Install project dependencies"
npm install

echo "==> 3. Configure local PostgreSQL role + database"
sudo -u postgres psql <<'SQL'
DO $$
BEGIN
  IF NOT EXISTS (SELECT FROM pg_roles WHERE rolname = 'cardmarket_user') THEN
    CREATE ROLE cardmarket_user LOGIN PASSWORD 'cardmarket_pass';
  END IF;
END
$$;

SELECT 'CREATE DATABASE cardmarket OWNER cardmarket_user'
WHERE NOT EXISTS (SELECT FROM pg_database WHERE datname = 'cardmarket')\gexec
SQL

echo "==> 4. Copy environment template (edit .env with real secrets afterward)"
if [ ! -f .env ]; then
  cp .env.example .env
  echo "Created .env — fill in GOOGLE_CLIENT_ID, STRIPE keys, etc. before going further."
fi

echo "==> 5. Generate Prisma client + run migrations"
npx prisma generate
npx prisma migrate dev --name init

echo "==> 6. Start the dev server"
npm run dev
