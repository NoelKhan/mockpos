# MockPOS — a cafe point-of-sale you can learn on

A realistic, Square-style POS built for **barista and cafe training**: custom menu with drink modifiers (size, milk, shots, syrups, temperature…), orders, split payments, cash drawer shifts, a bar/kitchen ticket queue, reports and printable tax invoices.

It runs as **iPhone/Android app, tablet app, desktop app and web app** from one codebase, so you can feel how the same system behaves on a phone at the counter, a tablet on the bar and a laptop in the back office.

> Payments are simulated and nothing connects to a real payment or tax system. Receipts and tax checks follow public guidance so you can learn the rules, but they are **not** valid tax documents.

## What you can do with it

| Area                    | Features                                                                                                                                                                                                                                                         |
| ----------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Register**            | Category tabs, search, modifier sheet (required/optional groups, defaults, price deltas), per-item notes, quantity merge, takeaway/dine-in, name for cup, table number, discounts (cashier limit 20%, manager override)                                          |
| **Checkout**            | Tip presets/custom, split the bill, cash with quick-tender buttons and change, simulated card terminal (approve/decline), other tender, partial payments                                                                                                         |
| **Invoice**             | Sequential invoice numbers, GST/VAT inclusive or sales tax exclusive, print, PDF share, copy text                                                                                                                                                                |
| **Bar / Kitchen**       | Live ticket queue (Queued → Preparing → Ready → Collected), urgency timers, bar vs kitchen filter, recall; **updates appear instantly on every device** (server push)                                                                                            |
| **Orders**              | Unpaid tabs, edit open orders, void, refund (manager), full payment history                                                                                                                                                                                      |
| **Menu**                | Mark items sold out (86) from any role, manager editor for items, categories, option groups                                                                                                                                                                      |
| **Cash drawer**         | Open with float, running expected cash, count and close with variance                                                                                                                                                                                            |
| **Reports**             | Sales, net, tax, tips, payment mix, top items, categories, sales by hour, day navigation                                                                                                                                                                         |
| **Staff & roles**       | PIN sign-in, cashier / barista / manager permissions, instant revocation                                                                                                                                                                                         |
| **Tax documents**       | Region presets (AU, NZ, UK, US, EU), tax ID validators, **Tax check** against the region's invoice rules, gapless invoice numbers, credit/adjustment notes, bill-to details for business customers                                                               |
| **Refunds**             | Partial refunds by item and quantity, exact tax and tip returned, refund method, restock, credit note per refund                                                                                                                                                 |
| **Customers & loyalty** | Customer book, stamp card with free-drink redemption, business tax ID on invoices                                                                                                                                                                                |
| **Inventory**           | Stock and par levels on items and options, auto sell-out, deliveries, waste, counts, reorder list                                                                                                                                                                |
| **Printing**            | Thermal receipts (ESC/POS) to a LAN printer or the built-in virtual printer, cash drawer kick, printable Z report                                                                                                                                                |
| **Card terminal**       | Simulated terminal: tap/chip/swipe, PIN over the contactless limit, test cards and decline reasons                                                                                                                                                               |
| **Customer display**    | Order status screen for a second device (`/display`)                                                                                                                                                                                                             |
| **Training mode**       | Scored scenarios with stars, time target and a line-by-line check                                                                                                                                                                                                |
| **Two data modes**      | **Offline demo** (everything on the device) or **server** (shared menu, queue and till across devices). If the server drops, the menu stays available, bar taps and sold-out toggles queue up and sync on reconnect, and retried requests never duplicate a sale |

## Quick start (about 2 minutes)

Requirements: Node 22+, npm 10+.

```bash
cd mockpos
npm install

# A) Just try it in the browser, no server needed (offline demo mode)
npm run dev:web            # http://localhost:8081

# B) Full stack: API + web, shared data
make run                   # API :4000 + web :8081  (then Connection -> http://localhost:4000)
```

**Demo PINs** (dev/preview only): `1234` Noel (manager) · `2222` Sam (cashier) · `3333` Bailey (barista)

### Try it on a real phone or tablet

1. `make lan-ip` and put it in `apps/app/.env` (copy `.env.example`):
   `EXPO_PUBLIC_API_URL=http://192.168.1.20:4000`
2. `make run-server` in one terminal.
3. `make run-app` in another, scan the QR code with **Expo Go** (iOS/Android).
4. Do the same on a second device, ring a sale on the phone and watch it appear on the tablet's **Bar** tab.

Leave `EXPO_PUBLIC_API_URL` empty to use the offline demo on the device.

### Desktop app

```bash
make desktop               # builds the web bundle and opens the Electron shell
MOCKPOS_URL=https://pos.example.com npm start --prefix apps/desktop   # point it at a deployed server
```

## Environments

| Environment           | App flavour (`APP_ENV`)                         | Server                                                       | Who it is for                                            |
| --------------------- | ----------------------------------------------- | ------------------------------------------------------------ | -------------------------------------------------------- |
| **Development**       | `development` (`MockPOS Dev`, bundle id `.dev`) | `npm run dev:server` on your machine                         | Building features, Expo Go / dev client                  |
| **Staging / Preview** | `preview` (`MockPOS Preview`, `.preview`)       | `docker compose --profile staging` (:4001, demo data)        | Real-device testing and bug hunting, EAS internal builds |
| **Production**        | `production` (`MockPOS`)                        | `docker compose --profile production` (:4000, no demo staff) | The release you actually use                             |

The three flavours install side by side on a device (different bundle ids). See [docs/DEPLOYMENT.md](docs/DEPLOYMENT.md) for EAS builds, Docker, hosting and the release checklist.

## Repository layout

```
mockpos/
├── apps/
│   ├── app/       Expo (React Native + web) – the POS UI. Expo Router, React Query, Zustand
│   ├── server/    Fastify + SQLite API, serves the web build in production
│   └── desktop/   Electron shell around the web build
├── packages/
│   └── core/      Shared domain: pricing, tax, orders, invoices, reports, engine, HTTP client
├── docs/          Architecture, deployment, training drills
├── Dockerfile  docker-compose.yml  Makefile
```

Key idea: the UI only talks to a `PosApi` interface. On-device demo mode runs the `PosEngine` locally; server mode uses `HttpPosApi`; the server runs the very same engine. One set of business rules, tested once. See [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md).

## Commands

```bash
make help          # all targets
make test          # core + server tests (vitest)
make verify        # typecheck + lint + format check + tests + production builds
make e2e           # Playwright browser tests against the built server + web app (what CI also runs)
npm run dev:server # API with hot reload
npm run dev:web    # Expo web
npm run dev:app    # Expo dev server for Expo Go
```

## Training

[docs/TRAINING.md](docs/TRAINING.md) has guided drills (busy rush, split bills, declines, refunds, 86'ing oat milk, end-of-shift cash count) and a glossary of cafe/POS vocabulary.

## Working on it like a real project

- Branch per change: `feat/…`, `fix/…`; Conventional Commit messages (`feat(register): …`).
- Every change must keep `make verify` green. CI (`.github/workflows/mockpos-ci.yml`) runs the same.
- Business rules belong in `packages/core` with a test; screens stay thin.
- Report bugs as "what I tapped → what I expected → what happened", then fix them test-first.
- Bump the version in the three `package.json` files, update [CHANGELOG.md](CHANGELOG.md), tag `mockpos-vX.Y.Z` to publish the image.

### Ideas for the next prompts

Bluetooth receipt printers, a full offline sales queue, modifiers that change prep station, happy-hour pricing, item photos, recipes that deduct ingredients, tip pooling, multi-location, accessibility audit, OTA updates with `expo-updates`.

## Known limitations

- Card payments are simulated; no real money moves.
- Server push uses long-polling (works everywhere, ~1 request per 25 s per device); reverse proxies must allow 35 s read timeouts.
- Sales and payments need a connection. Only idempotent actions (bar ticket moves, sold-out toggles) are queued while offline; the menu is cached from the last successful load.
- Tax invoices, tax IDs and the Tax check are for training and do not satisfy any tax authority's requirements. Tax ID validators check format and checksum only (no lookups against ABR, VIES or HMRC).
- Printing to a network printer needs the server (a phone cannot open raw TCP sockets). Without a server the app shows the receipt a printer would produce. Printer addresses must be on a private network or `virtual`.
- The card terminal is a sandbox. Test cards are fictional and no card network is contacted.
- The SQLite driver is Node's built-in `node:sqlite`, which Node still marks experimental (warning is silenced in the container).
