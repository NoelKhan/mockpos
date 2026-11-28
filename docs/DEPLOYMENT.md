# Deployment & releases

Three environments, one codebase:

|                            | Development                              | Staging (preview)                              | Production                                     |
| -------------------------- | ---------------------------------------- | ---------------------------------------------- | ---------------------------------------------- |
| App flavour (`APP_ENV`)    | `development`                            | `preview`                                      | `production`                                   |
| App name / bundle id       | MockPOS Dev / `com.noelkhan.mockpos.dev` | MockPOS Preview / `.preview`                   | MockPOS / `com.noelkhan.mockpos`               |
| Server                     | `npm run dev:server`                     | container, `APP_ENV=staging`, `SEED_DEMO=true` | container, `APP_ENV=production`, no demo staff |
| Data                       | `apps/server/data/dev.db`                | `staging-data` volume                          | `production-data` volume                       |
| Plain-http servers allowed | yes                                      | yes                                            | no (https only)                                |

## 1. Server (API + web) with Docker

```bash
cp .env.example .env            # fill in secrets
openssl rand -hex 32            # use for STAGING_JWT_SECRET / PRODUCTION_JWT_SECRET

docker compose --profile staging    up --build -d   # http://localhost:4001
docker compose --profile production up --build -d   # http://localhost:4000
```

The image contains the API **and** the exported web app, so opening the server URL in a browser gives you the POS and it automatically talks to the same origin.

| Variable           | Default                                          | Notes                                                                                                                                                     |
| ------------------ | ------------------------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `JWT_SECRET`       | –                                                | **Required in production**, 32+ chars                                                                                                                     |
| `SEED_DEMO`        | `true` outside production, `false` in production | Demo menu + demo PIN staff on first run                                                                                                                   |
| `SEED_MANAGER_PIN` | random                                           | First-run manager PIN when `SEED_DEMO=false`; if unset a random PIN is printed once in the logs                                                           |
| `CORS_ORIGINS`     | none                                             | Comma-separated origins allowed when the web app is hosted elsewhere, e.g. `https://pos.example.com` or `mockpos://app` for the desktop app in production |
| `DATABASE_PATH`    | `/data/mockpos.db` in the image                  | Mount a persistent volume at `/data`                                                                                                                      |
| `TOKEN_TTL`        | `12h`                                            | Session length                                                                                                                                            |
| `LOGIN_RATE_LIMIT` | `10`                                             | Login attempts per IP per minute                                                                                                                          |
| `DEFAULT_TIMEZONE` | `Australia/Sydney`                               | Used for the first-run settings; change later in Settings                                                                                                 |
| `APP_ENV`          | derived                                          | Label returned by `/health`                                                                                                                               |

Hosting: any container host with a persistent disk and HTTPS termination works (Fly.io, Render, Railway, a VPS behind Caddy/Nginx). Run **one instance** only (SQLite; the change feed is also in-memory). If you put a reverse proxy in front, allow read timeouts of at least 35 s for `/api/v1/changes` and do not buffer it. Set the health check to `GET /api/v1/health`.

Backups: copy `/data/mockpos.db` (and `-wal` file) while idle, or `sqlite3 mockpos.db ".backup backup.db"`.

Staging is allowed to break. Never point staging at the production volume.

## 2. Mobile apps (iOS / Android) with EAS

One-time setup (needs a free Expo account; Apple Developer account for iOS device builds):

```bash
npm i -g eas-cli
cd apps/app
eas login
eas init                     # creates the project id; export EAS_PROJECT_ID or paste it in app.config.ts
```

Set the server each build talks to in `apps/app/eas.json` (`env.EXPO_PUBLIC_API_URL`). Leave it empty for offline demo builds, or enter your deployed URL, e.g. `https://pos-staging.example.com`.

| Goal                          | Command                                                    | Result                                                                                      |
| ----------------------------- | ---------------------------------------------------------- | ------------------------------------------------------------------------------------------- |
| Quick look, no accounts       | `npm run dev:app` + Expo Go                                | Dev server over your Wi-Fi                                                                  |
| Dev client (native debugging) | `npm run eas:dev`                                          | Simulator build / dev client                                                                |
| **Real-device bug hunting**   | `npm run eas:preview`                                      | Internal build: Android APK link, iOS ad-hoc (`eas device:create` to register phones first) |
| **Release**                   | `npm run eas:prod` then `eas submit -p ios` / `-p android` | TestFlight / Play internal testing, then store                                              |

Tip: because each flavour has a different bundle id you can keep **Dev, Preview and Production side by side** on the same phone.

## 3. Web

- Served by the container (recommended), or
- Static hosting: `npm run build:web` → upload `apps/app/dist` to Netlify/Vercel/Cloudflare Pages with an SPA fallback to `index.html`. Build with `EXPO_PUBLIC_API_URL=https://api.example.com` and add that site to the server's `CORS_ORIGINS`.

## 4. Desktop (macOS / Windows / Linux)

```bash
cd apps/desktop
npm install
npm run dist           # installers in apps/desktop/release (unsigned)
```

Code signing/notarisation is not configured. Point the shell at a server with `MOCKPOS_URL`, or leave it unset to use the bundled app (offline demo, or enter a server in **More → Server connection**; add `mockpos://app` to the server's `CORS_ORIGINS`).

## 5. Release checklist

1. `make verify` is green on `master` (CI too).
2. Bump `version` in the root, `apps/app`, `apps/server`, `packages/core` `package.json`; update `CHANGELOG.md`.
3. Deploy **staging** (`docker compose --profile staging up --build -d`) and build **preview** apps (`npm run eas:preview`). Run the drills in `docs/TRAINING.md` on at least one phone, one tablet and the desktop app.
4. Fix what you find; repeat until clean.
5. `git tag mockpos-vX.Y.Z && git push --tags` → CI publishes `ghcr.io/<you>/mockpos:X.Y.Z`.
6. Deploy that image to production; build `npm run eas:prod`; submit.
7. Keep the previous image tag; rolling back is redeploying it (the SQLite file is forward compatible within a minor version).

## Troubleshooting

| Symptom                                           | Fix                                                                                                                          |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| Phone says "Cannot reach the server"              | Use the computer's LAN IP, not `localhost`; same Wi-Fi; allow port 4000 in the firewall; **More → Server connection → Test** |
| Android release build can't call `http://` server | Only dev/preview builds allow cleartext. Use https for production                                                            |
| Browser/desktop shows CORS errors                 | Add the page origin to `CORS_ORIGINS`                                                                                        |
| Server exits at start in production               | `JWT_SECRET` missing/short                                                                                                   |
| "Open a shift" when paying                        | Expected: **More → Cash drawer & shift → Open shift** (or turn off _Require an open shift_ in Settings)                      |

## Receipt printers

Printing is done by the server, not the phone. In **Business settings -> Receipt printer** enter the printer's private LAN address (for example `192.168.1.50`, port `9100`) or `virtual` (the default) to keep jobs in memory and show the paper preview. Public addresses are rejected so the server cannot be used to reach arbitrary hosts, and loopback addresses are only allowed outside production. Run the server on the same network as the printer (a cloud host cannot reach a printer behind your router). Printing was tested against a local TCP listener, not physical hardware.
