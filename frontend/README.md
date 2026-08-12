# WeGoExchange Frontend

The WeGoExchange web application is built with React, TypeScript, Vite, and
Tailwind CSS. It presents token selection, quotes, swap routing, wallet
connections, support, and administrative interfaces.

## Requirements

- Node.js 20
- npm

## Setup and development

```bash
npm install
npm run dev
```

The development server listens on `http://localhost:3000` by default. Requests
to `/api` are proxied to `http://localhost:5000`.

## Environment configuration

Vite loads environment files from this directory. Common settings are:

- `VITE_API_PROXY_TARGET` — backend URL used by the development proxy
- `VITE_API_PROXY_SECURE` — TLS verification for the proxy
- `VITE_DEV_SERVER_HOST` and `VITE_DEV_SERVER_PORT` — development listener
- `VITE_PREVIEW_HOST` and `VITE_PREVIEW_PORT` — preview listener
- `VITE_API_BASE_URL` — API base URL used by a selected build mode
- `VITE_EVM_RPC_URLS` and `VITE_SOLANA_RPC_URLS` — optional public RPC lists

Only variables prefixed with `VITE_` are exposed to browser code. They must
never contain secrets, private keys, passwords, or privileged API credentials.

## Build

```bash
npm run build
```

The production output is written to `dist/`. Test it locally with:

```bash
npm run preview
```

## Lint

```bash
npm run lint
```

## Main directories

```text
src/api/          Backend API client
src/components/   Shared interface components
src/hooks/        Data and wallet hooks
src/pages/        Routed application pages
src/utils/        Pair, theme, and wallet utilities
public/           Static images, icons, robots.txt, and sitemap.xml
```
