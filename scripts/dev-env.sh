#!/usr/bin/env bash
#
# dev-env.sh - CosmicBrain Development Environment Manager
#
# Commands:
#   bringup  - Start all services (postgres, supertokens, minio), wait for readiness, push DB schema
#   teardown - Stop all containers gracefully
#   reset    - Full teardown + bringup (clean slate for demos)
#   status   - Show running containers status
#
# Usage:
#   ./scripts/dev-env.sh bringup
#   ./scripts/dev-env.sh teardown
#   ./scripts/dev-env.sh reset
#   ./scripts/dev-env.sh status
#
# Or via npm:
#   npm run dev:up
#   npm run dev:down
#   npm run dev:reset
#   npm run dev:status

set -euo pipefail

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_DIR="$(dirname "$SCRIPT_DIR")"

# Colors for output
RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
BLUE='\033[0;34m'
NC='\033[0m' # No Color

log_info() {
  echo -e "${BLUE}[INFO]${NC} $1"
}

log_success() {
  echo -e "${GREEN}[OK]${NC} $1"
}

log_warn() {
  echo -e "${YELLOW}[WARN]${NC} $1"
}

log_error() {
  echo -e "${RED}[ERROR]${NC} $1"
}

# Check if Docker is running
check_docker() {
  if ! docker info >/dev/null 2>&1; then
    log_error "Docker is not running. Please start Docker first."
    exit 1
  fi
}

# Wait for a port to be available
wait_for_port() {
  local host=$1
  local port=$2
  local name=$3
  local timeout=${4:-60}
  
  log_info "Waiting for $name ($host:$port)..."
  
  local start_time=$(date +%s)
  while ! nc -z "$host" "$port" >/dev/null 2>&1; do
    local current_time=$(date +%s)
    local elapsed=$((current_time - start_time))
    
    if [ $elapsed -ge $timeout ]; then
      log_error "$name failed to start within ${timeout}s"
      return 1
    fi
    
    sleep 1
  done
  
  log_success "$name is ready"
}

# Wait for HTTP endpoint to be healthy
wait_for_http() {
  local url=$1
  local name=$2
  local timeout=${3:-120}
  
  log_info "Waiting for $name ($url)..."
  
  local start_time=$(date +%s)
  while ! curl -sf "$url" >/dev/null 2>&1; do
    local current_time=$(date +%s)
    local elapsed=$((current_time - start_time))
    
    if [ $elapsed -ge $timeout ]; then
      log_error "$name failed to become healthy within ${timeout}s"
      return 1
    fi
    
    sleep 2
  done
  
  log_success "$name is healthy"
}

# Ensure .env has MinIO configuration
ensure_env_config() {
  local env_file="$PROJECT_DIR/.env"
  
  if [ ! -f "$env_file" ]; then
    log_warn ".env file not found, creating from .env.example..."
    if [ -f "$PROJECT_DIR/.env.example" ]; then
      cp "$PROJECT_DIR/.env.example" "$env_file"
      log_success "Created .env from .env.example"
    else
      log_error ".env.example not found. Please create .env manually."
      exit 1
    fi
  fi
  
  # Check if S3/MinIO config is present
  if ! grep -q "^BLOB_BACKEND=" "$env_file" 2>/dev/null; then
    log_warn ".env missing blob storage config. Adding MinIO defaults..."
    cat >> "$env_file" << 'EOF'

# Blob storage backend (S3/MinIO) - Added by dev-env.sh
BLOB_BACKEND=s3
S3_BUCKET=cb-dev
AWS_REGION=us-east-1
S3_ENDPOINT=http://localhost:9000
S3_FORCE_PATH_STYLE=true
AWS_ACCESS_KEY_ID=minioadmin
AWS_SECRET_ACCESS_KEY=minioadmin
EOF
    log_success "Added MinIO configuration to .env"
  fi
}

# Start all services
bringup() {
  log_info "=== CosmicBrain Dev Environment Bringup ==="
  
  check_docker
  ensure_env_config
  
  cd "$PROJECT_DIR"
  
  # Start services
  log_info "Starting Docker services (postgres, supertokens, minio)..."
  docker compose up -d --quiet-pull
  
  # Wait for services to be ready
  log_info "Waiting for services to be ready..."
  
  # Postgres
  wait_for_port "127.0.0.1" 5432 "PostgreSQL" 60
  
  # SuperTokens
  wait_for_http "http://127.0.0.1:3567/hello" "SuperTokens" 120
  
  # MinIO (API)
  wait_for_http "http://127.0.0.1:9000/minio/health/ready" "MinIO" 60
  
  # Push database schema
  log_info "Pushing database schema..."
  if npm run db:push 2>&1 | tail -5; then
    log_success "Database schema pushed"
  else
    log_warn "Database schema push had warnings (may be OK if already applied)"
  fi
  
  echo ""
  log_success "=== Dev environment is ready! ==="
  echo ""
  echo "Services running:"
  echo "  • PostgreSQL:  localhost:5432"
  echo "  • SuperTokens: http://localhost:3567"
  echo "  • MinIO API:   http://localhost:9000"
  echo "  • MinIO UI:    http://localhost:9001 (admin: minioadmin/minioadmin)"
  echo ""
  echo "Start the dev server with:"
  echo "  npm run dev"
  echo ""
}

# Stop all services
teardown() {
  log_info "=== CosmicBrain Dev Environment Teardown ==="
  
  check_docker
  
  cd "$PROJECT_DIR"
  
  log_info "Stopping Docker services..."
  docker compose down --remove-orphans
  
  log_success "All services stopped"
  echo ""
  echo "Note: Data volumes are preserved. Use 'docker compose down -v' to remove them."
}

# Full reset (teardown + bringup)
reset() {
  log_info "=== CosmicBrain Dev Environment Reset ==="
  
  check_docker
  
  cd "$PROJECT_DIR"
  
  log_info "Stopping and removing all containers and volumes..."
  docker compose down -v --remove-orphans
  
  log_success "Clean slate ready"
  echo ""
  
  bringup
}

# Show status
status() {
  log_info "=== CosmicBrain Dev Environment Status ==="
  
  check_docker
  
  cd "$PROJECT_DIR"
  
  echo ""
  docker compose ps
  echo ""
  
  # Check individual services
  echo "Service health checks:"
  
  if nc -z 127.0.0.1 5432 2>/dev/null; then
    echo "  ✅ PostgreSQL (localhost:5432)"
  else
    echo "  ❌ PostgreSQL (not running)"
  fi
  
  if curl -sf http://127.0.0.1:3567/hello >/dev/null 2>&1; then
    echo "  ✅ SuperTokens (http://localhost:3567)"
  else
    echo "  ❌ SuperTokens (not running or unhealthy)"
  fi
  
  if curl -sf http://127.0.0.1:9000/minio/health/ready >/dev/null 2>&1; then
    echo "  ✅ MinIO (http://localhost:9000)"
  else
    echo "  ❌ MinIO (not running or unhealthy)"
  fi
  
  echo ""
}

# Show help
show_help() {
  echo "CosmicBrain Development Environment Manager"
  echo ""
  echo "Usage: $0 <command>"
  echo ""
  echo "Commands:"
  echo "  bringup   Start all services and prepare the environment"
  echo "  teardown  Stop all services gracefully"
  echo "  reset     Full teardown + bringup (clean slate)"
  echo "  status    Show running containers and health status"
  echo "  help      Show this help message"
  echo ""
  echo "npm shortcuts:"
  echo "  npm run dev:up     # bringup"
  echo "  npm run dev:down   # teardown"
  echo "  npm run dev:reset  # reset"
  echo "  npm run dev:status # status"
}

# Main
case "${1:-help}" in
  bringup|up|start)
    bringup
    ;;
  teardown|down|stop)
    teardown
    ;;
  reset|restart)
    reset
    ;;
  status|ps)
    status
    ;;
  help|--help|-h)
    show_help
    ;;
  *)
    log_error "Unknown command: $1"
    echo ""
    show_help
    exit 1
    ;;
esac
