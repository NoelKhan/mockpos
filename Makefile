.PHONY: help install run run-server run-web run-app test e2e lint typecheck format clean build verify \
        docker-staging docker-prod desktop lan-ip

help: ## Show targets
	@grep -E '^[a-zA-Z_-]+:.*?## ' $(MAKEFILE_LIST) | awk 'BEGIN {FS = ":.*?## "}; {printf "  %-16s %s\n", $$1, $$2}'

install: ## Install all workspace dependencies
	npm install

run: ## Start API (:4000) and Expo web (:8081) together
	@echo "API  -> http://localhost:4000   Web -> http://localhost:8081 (Connection screen: use the API URL)"
	@$(MAKE) -j2 run-server run-web

run-server: ## API server with demo data and hot reload
	npm run dev:server

run-web: ## Expo web (desktop browser)
	npm run dev:web

run-app: ## Expo dev server for phones/tablets (scan the QR with Expo Go)
	npm run dev:app

test: ## Unit + integration tests (core, server)
	npm test

lint: ## ESLint
	npm run lint

e2e: build ## Browser end-to-end tests (Playwright; first run: npx playwright install chromium)
	npm run test:e2e

typecheck: ## TypeScript across all workspaces
	npm run typecheck

format: ## Prettier
	npm run format

build: ## Production web export + server bundle
	npm run build

verify: ## Everything CI runs: typecheck, lint, tests, build
	npm run verify

docker-staging: ## Run the staging container on :4001 (needs .env)
	docker compose --profile staging up --build

docker-prod: ## Run the production container on :4000 (needs .env)
	docker compose --profile production up --build

desktop: ## Build the web bundle and launch the Electron desktop shell
	cd apps/desktop && npm install && npm run build:web && npm start

lan-ip: ## Print this machine's LAN address for EXPO_PUBLIC_API_URL
	@ipconfig getifaddr en0 2>/dev/null || hostname -I 2>/dev/null | awk '{print $$1}'

clean: ## Remove build output and caches
	rm -rf apps/app/dist apps/app/.expo apps/server/dist apps/desktop/web apps/desktop/release coverage
	find . -name '*.tsbuildinfo' -not -path './node_modules/*' -delete
