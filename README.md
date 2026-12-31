# Ski Downrush

**Ski Downrush** is a 3D alpine skiing web game built with [Three.js](https://threejs.org/) and [Vite](https://vite.dev/), structured around a **security-first static web architecture** ready for deployment on Cloudflare Pages.

## Features

- **3D Alpine Slope Starter**: Procedural snow run, alpine pine trees, red/blue slalom gates, directional lighting with shadows, smooth carving controls (`A`/`D`, Arrow keys, or pointer/touch drag), pause (`Space`), and quick reset (`R`).
- **Security-First Defaults**:
  - Strict `.gitignore` blocking `.env*`, `*.local`, Firebase Admin SDK JSON files (`serviceAccountKey.json`, `*-firebase-adminsdk-*.json`), private keys (`*.pem`, `*.key`), dependencies, and build artifacts.
  - Strict static HTTP security headers in `public/_headers` (Content Security Policy without `unsafe-inline` or `unsafe-eval`, HSTS, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy`, COOP, and CORP).
  - Safe DOM updates using `textContent` only (no `innerHTML` or string-evaluated sinks).
  - Local bundled Three.js dependency (zero third-party runtime CDN scripts).
  - Built-in pre-commit secret scanner (`npm run scan:secrets`).

## Project Structure

```text
ski-downrush/
├── .env.example             # Public client env variable names (placeholders only)
├── .gitignore               # Strict ignore rules for secrets, keys, and build output
├── index.html               # Strict-CSP-compliant HTML5 entrypoint
├── package.json             # Dependencies and npm scripts
├── vite.config.js           # Static production build configuration
├── public/
│   └── _headers             # Cloudflare Pages security headers
├── scripts/
│   └── scan-secrets.mjs     # Zero-dependency secret & sensitive-file scanner
└── src/
    ├── main.js              # Bootstrap and safe HUD telemetry binding
    ├── config/
    │   └── env.js           # Frozen, validated VITE_* client config reader
    ├── game/
    │   └── SkiScene.js      # Modular Three.js 3D skiing scene and loop
    └── styles/
        └── main.css         # Responsive, accessible alpine HUD styling
```

## Getting Started

### Prerequisites

- Node.js 20+ and npm

### Local Development

```bash
npm install
cp .env.example .env.local
npm run dev
```

### Production Build & Secret Scan

```bash
npm run scan:secrets
npm run build
npm run preview
```

The production build writes static files (including `_headers`) to `dist/`.

## Security & Environment Configuration

Never commit `.env`, `.env.local`, Firebase Admin service account JSON files, Personal Access Tokens, or private keys to this repository.

### 1. Antigravity Project Settings > Environment (Private Automation & CLI Credentials)

Store private credentials used by build/deploy automation or CLI tools here — **never** in Git or in `VITE_*` variables:

- `FIREBASE_TOKEN` (or `GOOGLE_APPLICATION_CREDENTIALS` path) for non-interactive Firebase CLI deployments.
- `CLOUDFLARE_API_TOKEN` and `CLOUDFLARE_ACCOUNT_ID` if deploying via Wrangler CLI.
- Any backend admin secrets or private signing keys.

### 2. Cloudflare Pages Environment Variables

- **Static frontend build variables** (`VITE_*` prefix only): safe public client configuration injected into the static bundle at build time (e.g., `VITE_APP_NAME`, `VITE_APP_ENV`, `VITE_API_BASE_URL`, or public Firebase Web SDK identifiers like `VITE_FIREBASE_API_KEY`, `VITE_FIREBASE_AUTH_DOMAIN`, `VITE_FIREBASE_PROJECT_ID`, `VITE_FIREBASE_STORAGE_BUCKET`, `VITE_FIREBASE_MESSAGING_SENDER_ID`, `VITE_FIREBASE_APP_ID`). Note that Firebase Web SDK config values are public identifiers — protect user data strictly with Firebase Security Rules and Firebase App Check.
- **Private server-side secrets** (only if you later add Cloudflare Pages Functions): configure as **Encrypted** variables without the `VITE_` prefix so they are never bundled into client JavaScript.

### Updating Content Security Policy (CSP)

The default `public/_headers` sets `connect-src 'self'`. If you later enable Firebase Web SDK or a hosted leaderboard API, add only the exact required `https://` origins to `connect-src` in `public/_headers`.

## Deployment on Cloudflare Pages

- **Build command**: `npm run build`
- **Build output directory**: `dist`
- **Node version**: `22` (set via `NODE_VERSION` in Cloudflare Pages Environment Variables if needed)
