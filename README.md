# WeGoExchange Platform

The full-stack application for the WeGoExchange website and cryptocurrency
exchange interface. The React frontend presents swap, wallet, support, and
administration flows. The Express backend provides the API and integrates with
the supported exchange and DeFi providers.

## Repository structure

```text
.
|-- backend/    Express API and provider integrations
|-- frontend/   React, TypeScript, and Vite web application
`-- nodemon.json
```

See [backend/README.md](backend/README.md) and
[frontend/README.md](frontend/README.md) for component-specific details.

## Requirements

- Node.js 20
- npm
- Credentials for any external providers you intend to enable

## Local development

Install dependencies in both applications:

```bash
cd backend
npm install
cd ../frontend
npm install
```

Configure the untracked environment files for your machine. Never commit API
keys, passwords, private keys, database URLs, or production environment files.

Start the backend in one terminal:

```bash
cd backend
npm run dev
```

Start the frontend in another terminal:

```bash
cd frontend
npm run dev
```

By default, the backend listens on `http://localhost:5000` and the frontend on
`http://localhost:3000`. The Vite development server proxies `/api` requests to
the backend.

## Verification

```bash
curl http://localhost:5000/health
cd frontend
npm run lint
npm run build
```

## Production notes

- Build the frontend with `npm run build`; deploy the generated `frontend/dist`
  directory to a static host.
- Run `backend/server.js` with Node.js on an application host.
- Configure secrets through the hosting provider's environment settings.
- Set `CORS_ORIGINS` to the deployed frontend origin.
- Serve both applications over HTTPS and restrict administrative endpoints.

This repository is private and proprietary to WeGoExchange.
"# wegoexchange-blockchain" 
