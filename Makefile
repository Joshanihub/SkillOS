# SkillOS Development Commands

.PHONY: help db-up db-down db-reset db-seed db-shell db-logs test-db

help: ## Show this help message
	@echo "SkillOS Development Commands"
	@echo ""
	@grep -E '^[a-zA-Z_-]+:.*?## .*$$' $(MAKEFILE_LIST) | sort | awk 'BEGIN {FS = ":.*?## "}; {printf "\033[36m%-20s\033[0m %s\n", $$1, $$2}'

# ============================================================================
# Database Management
# ============================================================================

db-up: ## Start local Postgres container
	@echo "🐘 Starting PostgreSQL 18..."
	docker-compose up -d postgres
	@echo "⏳ Waiting for database to be healthy..."
	@timeout 30 sh -c 'until docker-compose exec -T postgres pg_isready -U skillos -d skillos_dev > /dev/null 2>&1; do sleep 1; done'
	@echo "✅ Database is ready"

db-down: ## Stop local Postgres container
	@echo "🛑 Stopping PostgreSQL..."
	docker-compose down

db-reset: ## Reset database (WARNING: deletes all data)
	@echo "⚠️  Resetting database (this will delete all data)..."
	@read -p "Are you sure? [y/N] " -n 1 -r; \
	echo; \
	if [[ $$REPLY =~ ^[Yy]$$ ]]; then \
		docker-compose down -v; \
		docker volume rm skillos-dev-db_postgres_data 2>/dev/null || true; \
		$(MAKE) db-up; \
		$(MAKE) db-migrate; \
		$(MAKE) db-seed; \
		echo "✅ Database reset complete"; \
	else \
		echo "❌ Reset cancelled"; \
	fi

db-migrate: ## Run Prisma migrations
	@echo "📦 Running migrations..."
	cd platform && npx prisma migrate deploy
	@echo "✅ Migrations complete"

db-migrate-dev: ## Create and apply a new migration (development)
	@echo "📦 Creating new migration..."
	cd platform && npx prisma migrate dev
	@echo "✅ Migration created and applied"

db-seed: ## Seed database with test data
	@echo "🌱 Seeding database..."
	cd platform && npx prisma db seed
	@echo "✅ Seed complete"

db-shell: ## Open psql shell to local database
	@echo "🐚 Opening database shell..."
	docker-compose exec postgres psql -U skillos -d skillos_dev

db-logs: ## Show database logs
	docker-compose logs -f postgres

db-status: ## Show database connection status
	@echo "🔍 Database Status:"
	@docker-compose ps postgres
	@echo ""
	@echo "📊 Connection Info:"
	@echo "  Host:     localhost:5434"
	@echo "  Database: skillos_dev"
	@echo "  User:     skillos"
	@echo ""
	@docker-compose exec postgres psql -U skillos -d skillos_dev -c "SELECT version();" 2>/dev/null || echo "❌ Database not running. Run 'make db-up' first."

# ============================================================================
# Development
# ============================================================================

dev: db-up ## Start development server
	@echo "🚀 Starting Next.js development server..."
	cd platform && npm run dev

install: ## Install dependencies
	@echo "📦 Installing platform dependencies..."
	cd platform && npm install
	@echo "📦 Installing CLI dependencies..."
	cd cli && npm install
	@echo "✅ Dependencies installed"

build: ## Build the platform
	@echo "🔨 Building platform..."
	cd platform && npm run build
	@echo "✅ Build complete"

# ============================================================================
# Testing
# ============================================================================

test: ## Run all tests
	@echo "🧪 Running tests..."
	cd platform && npm test
	@echo "✅ Tests complete"

test-db: db-up ## Run tests that require database
	@echo "🧪 Running database tests..."
	cd platform && npm run test:grounding
	cd platform && npm run test:adapters
	@echo "✅ Database tests complete"

evidence-gates: ## Run all 6 platform evidence gates locally (FS-21)
	@echo "🛡️  Running Platform Evidence Gates locally..."
	cd platform && npm run test:evidence-gates
	@echo "✅ Evidence gates complete"

lint: ## Run linter
	@echo "🔍 Linting..."
	cd platform && npm run lint
	@echo "✅ Lint complete"

typecheck: ## Run TypeScript type checking
	@echo "🔍 Type checking..."
	cd platform && npx tsc --noEmit
	@echo "✅ Type check complete"

# ============================================================================
# Production Safety
# ============================================================================

check-env: ## Verify .env.local doesn't point at production
	@echo "🔐 Checking environment configuration..."
	@if grep -q "ep-silent-morning-azxq8bzr" platform/.env.local 2>/dev/null; then \
		echo "❌ ERROR: .env.local contains production Neon host!"; \
		echo "   This is dangerous. Use .env.local.example as a template."; \
		exit 1; \
	else \
		echo "✅ Environment configuration is safe"; \
	fi

# ============================================================================
# Cleanup
# ============================================================================

clean: ## Clean build artifacts and caches
	@echo "🧹 Cleaning..."
	cd platform && rm -rf .next node_modules/.cache
	@echo "✅ Clean complete"

clean-all: clean db-down ## Clean everything including database
	@echo "🧹 Deep cleaning..."
	docker volume rm skillos-dev-db_postgres_data 2>/dev/null || true
	@echo "✅ Deep clean complete"
