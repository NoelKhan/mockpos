# Architecture

```mermaid
flowchart LR
  subgraph Clients
    P[Phone / tablet<br/>Expo app]
    W[Web / Desktop<br/>Expo web + Electron]
  end
  subgraph core [@mockpos/core]
    API[PosApi interface]
    ENG[PosEngine<br/>pricing, tax, orders,<br/>shifts, permissions]
    HTTP[HttpPosApi]
  end
  S[Fastify server<br/>JWT + rate limit]
  DB[(SQLite)]
  LS[(Device storage<br/>AsyncStorage)]

  P & W --> API
  API -- offline demo --> ENG --> LS
  API -- server mode --> HTTP --> S --> ENG
  ENG --> DB
```

## Design decisions

- **Money is integer cents** everywhere. Tax is computed once per order (not per line) to avoid rounding drift; inclusive and exclusive modes are both supported.
- **The server never trusts client prices.** The register sends item ids + modifier ids; `buildOrderLine` prices them from the catalog and validates required/maximum selections. The app uses the same function for its live total, so what you see is what is charged.
- **One engine, three hosts.** `PosEngine` talks to a small `Repository` interface. Implementations: `JsonStoreRepository` (AsyncStorage / memory) and `SqliteRepository` (server). Because of this the whole business flow is unit-tested without HTTP, and the HTTP layer is tested end to end.
- **Roles are enforced in the engine**, not only hidden in the UI (`permissions.ts`). The server re-reads the staff record on every request, so deactivating someone takes effect immediately.
- **Serialised writes.** The repository exposes `transaction()`: a mutex (and a SQL transaction on SQLite) so concurrent requests cannot create duplicate order numbers or double-pay an order.
- **Order lifecycle** has two axes: payment (`open → paid | void | refunded`) and fulfillment (`queued → preparing → ready → completed`). Split payments keep an order `open` until the balance reaches zero.
- **Cash drawer** totals are updated on the shift as payments and refunds happen, so expected cash is always a simple sum.

## Realtime and resilience

- **Push:** `GET /api/v1/changes?since=<seq>&wait=25` is a long-poll. The server bumps a counter after every successful mutation and wakes waiting clients; the app then refetches what is on screen. Long-polling works in React Native, browsers and Electron without extra libraries. Polling every 8 s remains as a safety net.
- **Safe retries:** `HttpPosApi` sends an `Idempotency-Key` with every mutating request and retries network failures twice. The server replays the stored result for a repeated key (per staff member, 24 h, in memory), so a lost response can never create a second order or payment.
- **Offline behaviour:** catalog and settings are cached after each successful load. Bar ticket moves and sold-out toggles are idempotent, so the app applies them optimistically, stores them in an outbox and replays them in order when the connection returns. Sales and payments deliberately are not queued: the server owns order numbers, invoice numbers and the cash drawer.

## Server API (`/api/v1`)

Every response uses `{ success, data, meta, errors }`. Errors carry `code` (`VALIDATION_ERROR`, `UNAUTHORIZED`, `FORBIDDEN`, `NOT_FOUND`, `CONFLICT`, `RATE_LIMITED`) and optionally `field`.
Interactive listing: `GET /api/v1/docs`, machine readable: `GET /api/v1/openapi.json`.

| Area               | Endpoints                                                                                                                                                                              |
| ------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Auth               | `POST /auth/login` (PIN → bearer token, rate limited)                                                                                                                                  |
| Catalog            | `GET /catalog`, `POST/PUT/DELETE /categories`, `/items`, `/modifier-groups`, `PATCH /items/:id/availability`                                                                           |
| Orders             | `GET/POST /orders`, `GET/PUT /orders/:id`, `POST /orders/:id/payments`, `PATCH /orders/:id/fulfillment`, `POST /orders/:id/void`, `POST /orders/:id/refund`, `GET /orders/:id/invoice` |
| Shifts             | `GET /shifts/current`, `POST /shifts/open`, `POST /shifts/close`, `GET /shifts`                                                                                                        |
| Reports            | `GET /reports/daily?date=YYYY-MM-DD`, `GET /reports/z?date=YYYY-MM-DD`                                                                                                                 |
| Admin              | `GET/PATCH /settings`, `GET/POST/PUT /staff`                                                                                                                                           |
| Documents          | `GET /orders/:id/invoice`, `GET /orders/:id/refunds/:refundId/credit-note`, `GET /orders/:id/compliance?refundId=`                                                                     |
| Customers & stock  | `GET/POST/PUT /customers`, `GET /inventory`, `POST /inventory/adjustments`                                                                                                             |
| Display & printing | `GET /pickup-board` (public), `POST /print`, `GET /printer/jobs`                                                                                                                       |
| System             | `GET /health`                                                                                                                                                                          |

## Tax documents, refunds and stock

- **Regions** (`regions.ts`): a preset sets currency, locale, tax name, rate and mode, and the document wording. `compliance.ts` holds one small rule set per region (full invoice threshold, buyer details required above a total, seller tax ID, itemised tax) and returns pass / warn / fail checks with a plain-English reason.
- **Numbering:** invoice numbers are assigned when the final payment lands and are gapless within a trading day (`INV-YYYYMMDD-NNN`); credit notes use their own series. The Z report lists any gap it finds.
- **Refunds** (`refunds.ts`): `planRefund` works in cents with cumulative rounding, so refunding every item in several steps always adds up to the original tax and total. The last refund returns the remaining tip.
- **Stock** (`stock.ts`): sales deduct on final payment, refunds optionally restock, every change writes a `StockMovement`, and an item reaching zero is marked unavailable.
- **Printing:** `escpos.ts` turns the same text used for the on-screen receipt into ESC/POS bytes. The server sends them over TCP (port 9100) or keeps them in the virtual printer. Hosts must be private-network addresses (or `virtual`) so the server cannot be used to reach arbitrary hosts.
- **Card terminal** (`apps/app/src/services/terminal.ts`): a pure function of amount, entry method, test card and PIN that returns the terminal steps and an approved or declined outcome.
- **Data migrations:** `normalizeOrder` / `normalizeSettings` upgrade old records on read; SQLite adds columns and tables on start.

## Training mode

`apps/app/src/features/training/scenarios.ts` holds the scenarios and `scoreOrder`, a pure function that compares the order the trainee rang up with what the customer asked for (items, options, note, type, table, payment method, tip, customer). It is unit tested against orders built by the real engine.

## Theme

`ui/theme.ts` exposes a mutable palette. Components read colours while rendering and module-level style sheets rebuild through `onThemeChange`; the root layout remounts the UI when the theme changes (the session lives above that remount).

## Security notes

- PINs are hashed with scrypt on the server (salted SHA-256 iterations in offline demo mode). Brute force is throttled by `LOGIN_RATE_LIMIT` per IP per minute.
- Tokens are signed JWTs (`TOKEN_TTL`, default 12h = one shift). The app keeps the session in memory only, so closing or locking the app signs out.
- `JWT_SECRET` (32+ chars) is mandatory in production; the server refuses to start without it. Demo staff are not seeded in production unless you set `SEED_DEMO=true`.
- Helmet headers, a strict CSP for the bundled web app, CORS allow-list (`CORS_ORIGINS`), 1 MB body limit, all inputs validated with Zod.
- Invoice HTML escapes every user-supplied string.

## Adding a feature (example: a new payment type)

1. Add the type to `packages/core/src/types.ts` and `schemas.ts`.
2. Implement the rule in `engine.ts`; add tests in `engine.test.ts`.
3. Expose it in `routes.ts` and `http-client.ts` if it needs a new endpoint; extend `app.test.ts`.
4. Build the UI in `apps/app` using the hooks in `src/hooks/queries.ts`.
5. `make verify`.
