# Changelog

All notable changes to MockPOS. Versioning follows [SemVer](https://semver.org/).

## [0.3.1] - 2026-11-29

### Added

- Table floor in the Orders tab: free tables start a dine-in order, tables with an unpaid tab open it and show what is due.

### Changed

- New installs print to the virtual printer by default, so the Thermal button works without setup.

## [0.3.0] - 2026-10-10

Realism release: tax documents, refunds, stock, loyalty, printing and a scored training mode. Payments remain simulated; nothing connects to a real payment or tax system.

### Added

- Tax documents per region (AU, NZ, UK, US, EU): region presets, wording (TAX INVOICE, VAT INVOICE, RECEIPT...), tax ID validators (ABN checksum, NZ IRD, UK VAT, EIN, EU VAT format) and a **Tax check** that lists what a compliant document must contain and what is missing.
- Gapless invoice numbers per trading day; credit / adjustment notes numbered separately.
- Partial refunds by item and quantity with exact tax and tip returned, refund method, restock option, a full audit trail on the order and a credit note per refund.
- Customers with business name, tax ID, address and notes; bill-to details on invoices; "Billed to" on orders.
- Loyalty stamp card (configurable stamps for a free drink) with redeem at the register.
- Inventory: stock and par levels on items and options, automatic sell-out at zero, deliveries, waste and stock counts, movement history, reorder list, restock on refund.
- Tables list with quick picks for dine-in orders.
- End-of-day (Z) report: sales, tax, payments, refunds, voids, drawer variance, invoice sequence check, loyalty; print, PDF, text and thermal.
- Thermal printing: ESC/POS encoder, server-side TCP printer (LAN addresses only), a virtual printer that keeps the paper preview, test print and cash drawer kick.
- Card terminal sandbox: tap / chip / swipe, contactless limit with PIN prompt, test cards for approve, insufficient funds, generic decline, expired, stolen and timeout, auth code, RRN and terminal ID printed on receipts.
- Customer display (`/display`, no sign-in): preparing and ready-to-collect order numbers for a second screen.
- Training mode: six scored scenarios (beginner to advanced) with a per-line check, stars, time target and history.
- Dark mode with a saved preference.
- 25 end-to-end tests (8 new) and 140+ unit tests.

### Changed

- Refund API accepts either a reason (full refund) or an object with lines, method, reason and restock.
- Card payments now go through the terminal sandbox instead of a single approve/decline toggle.
- Existing data migrates automatically (single refunds become refund lists; SQLite gains customers, stock movements and refund dates).

## [0.2.0] - 2026-10-09

### Added

- Live updates: server change feed (long-poll) so the bar and orders refresh instantly across devices.
- Idempotency keys and automatic retries for mutating requests; duplicate-safe on flaky networks.
- Offline resilience: cached menu/settings, outbox for bar ticket moves and sold-out toggles, connection banner.
- "Practice rush" generator (More tab) that sends realistic unpaid orders to the bar.
- Playwright end-to-end suite (17 tests: sale, split bill, declines, roles, refunds, live bar, offline queue and reconnect, menu, tax, phone layout, shift close) wired into CI and `make e2e`.

### Fixed

- The shift-closed summary vanished immediately after closing the shift (found by the e2e suite).

## [0.1.0] - 2026-10-09

First complete version.

### Added

- Expo app (iOS, Android, web) with responsive layouts: phone tabs, tablet/desktop navigation rail with split register.
- Register with modifier sheet, discounts, open orders, split payments, cash/card/other tenders, simulated card terminal.
- Bar/kitchen ticket queue, orders list and detail, void and refund.
- Menu management (items, categories, option groups, sold-out toggles).
- Cash drawer shifts with variance, daily sales reports, staff and PIN roles, business settings.
- Printable/shareable invoices (text, HTML, PDF).
- Fastify + SQLite API with JWT auth, rate limiting, OpenAPI listing; offline demo engine with identical rules.
- Electron desktop shell, Dockerfile, compose profiles for staging and production, EAS profiles (development, preview, production), CI and release workflows.
