#!/usr/bin/env bash
# ==============================================================================
# StudyMate AI - Launcher Script
# ==============================================================================
set -e

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$DIR"

echo "========================================================"
echo "         🎓 StudyMate AI - Virtual Study Assistant      "
echo "  Multi-Agent System & Retrieval-Augmented Generation   "
echo "========================================================"
echo ""

MODE="${1:---all}"

ensure_env() {
    if [ ! -f "$DIR/.env" ] && [ -f "$DIR/.env.example" ]; then
        cp "$DIR/.env.example" "$DIR/.env"
        echo "⚠️  Created .env from .env.example. Set LLM_API_KEY in .env before chatting."
    elif [ -f "$DIR/.env" ]; then
        if grep -qE '^LLM_API_KEY=[[:space:]]*$' "$DIR/.env"; then
            echo "⚠️  Warning: LLM_API_KEY is empty in .env. Set your Groq/OpenAI-compatible key."
        fi
    fi
}

ensure_backend_deps() {
    if ! python3 -c "import fastapi, uvicorn, pypdf, psycopg, psycopg_pool" >/dev/null 2>&1; then
        echo "Installing Python FastAPI backend dependencies..."
        python3 -m pip install -r "$DIR/backend/requirements.txt" || true
    fi
}

ensure_frontend_deps() {
    if [ ! -d "$DIR/frontend/node_modules" ]; then
        echo "Installing frontend dependencies..."
        (cd "$DIR/frontend" && npm install)
    fi
}

stop_servers() {
    echo "🛑 Stopping any running StudyMate servers on ports 8080 and 5173..."
    PIDS=$(lsof -t -nP -iTCP:8080 -iTCP:5173 -sTCP:LISTEN 2>/dev/null || true)
    if [ -n "$PIDS" ]; then
        echo "$PIDS" | xargs kill 2>/dev/null || true
        sleep 1
        echo "Stopped PIDs: $PIDS"
    else
        echo "No running listeners found on ports 8080 or 5173."
    fi
}

start_frontend() {
    ensure_frontend_deps
    echo "🚀 Starting React + Tailwind CSS Web Frontend on http://localhost:5173..."
    cd "$DIR/frontend"
    npm run dev
}

start_backend() {
    ensure_env
    ensure_backend_deps
    echo "🐍 Starting Python FastAPI Backend on http://localhost:8080..."
    cd "$DIR/backend"
    python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8080 --reload --reload-dir "$DIR/backend/app"
}

wait_for_backend() {
    local pid="$1"
    local attempts=0
    local max_attempts=60
    while [ "$attempts" -lt "$max_attempts" ]; do
        if ! kill -0 "$pid" 2>/dev/null; then
            echo "❌ Backend process exited unexpectedly. Logs:"
            tail -n 30 /tmp/studymate-backend.log || true
            return 1
        fi
        if python3 -c "import urllib.request; urllib.request.urlopen('http://127.0.0.1:8080/health', timeout=2).read()" >/dev/null 2>&1; then
            echo "✅ Backend is ready on http://127.0.0.1:8080"
            return 0
        fi
        attempts=$((attempts + 1))
        sleep 0.5
    done
    echo "⚠️  Backend did not respond to /health within 30s; continuing anyway. Check /tmp/studymate-backend.log."
    return 0
}

case "$MODE" in
    --stop)
        stop_servers
        ;;
    --frontend)
        start_frontend
        ;;
    --backend)
        start_backend
        ;;
    --all|*)
        ensure_env
        ensure_backend_deps
        ensure_frontend_deps
        stop_servers
        echo "Starting StudyMate AI full platform..."
        echo "1. Launching Python FastAPI backend on port 8080..."
        python3 -m uvicorn app.main:app --app-dir "$DIR/backend" --host 127.0.0.1 --port 8080 --reload --reload-dir "$DIR/backend/app" > /tmp/studymate-backend.log 2>&1 &
        BACKEND_PID=$!
        trap "echo 'Shutting down services...'; pkill -P $BACKEND_PID 2>/dev/null || true; kill $BACKEND_PID 2>/dev/null || true; exit" SIGINT SIGTERM EXIT

        wait_for_backend "$BACKEND_PID"
        echo "2. Launching React Web Application on port 5173..."
        cd "$DIR/frontend"
        npm run dev
        ;;
esac
