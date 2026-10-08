# Changelog

All notable changes to MockPOS. Versioning follows [SemVer](https://semver.org/).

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
