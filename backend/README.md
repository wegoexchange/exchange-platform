# WeGoExchange Backend

The backend is an Express API that handles exchange quotes and transactions,
DeFi provider routing, wallet-related operations, support messages, and
administrative workflows.

## Requirements

- Node.js 20
- npm
- Provider credentials for the integrations you enable

## Setup

```bash
npm install
npm run dev
```

The development server uses Nodemon and listens on port `5000` unless `PORT`
is configured in `.env`.

Confirm that it is running:

```bash
curl http://localhost:5000/health
```

Expected response:

```json
{"success":true,"status":"ok"}
```

## Environment configuration

Create `backend/.env` locally and configure only the integrations required for
your environment. Important groups include:

- Server: `PORT`, `NODE_ENV`, `CORS_ORIGINS`, and `TRUST_PROXY`
- Storage: `DATABASE_URL` and provider-specific local store settings
- Providers: Changelly, Sushi, SideShift, Bridgers, OmniBridge, XSwap, and GMX
- KuCoin: broker credentials, account credentials, and live-operation flags
- Administration: `ADMIN_PASSWORD` and session settings
- Logging: request-log controls and log destinations

The `.env` file and `data/` directory are intentionally ignored by Git. Do not
commit credentials, private keys, passwords, customer data, or broker state.

For production, keep all live-operation flags disabled until credentials,
permissions, limits, and operational controls have been reviewed.

## API overview

- `GET /health` — service health
- `/api/currencies`, `/api/pairs`, `/api/estimate`, `/api/ranges` — quotes
- `/api/exchange` — exchange creation and status
- `/api/defi/*` — DeFi networks, tokens, quotes, swaps, and approvals
- `/api/solana/latest-blockhash` — Solana blockhash proxy
- `/api/support/*` — support messages
- `/api/admin/*` — authenticated administration

Additional KuCoin and broker routes are mounted under `/api`.

## Scripts

```bash
npm run dev
```

Automated tests are not currently configured; the existing `npm test` command
returns an error placeholder.
