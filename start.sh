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

start_frontend() {
    echo "🚀 Starting React + Tailwind CSS Web Frontend on http://localhost:5173..."
    cd "$DIR/frontend"
    npm run dev
}

start_ai_service() {
    echo "🧠 Starting Python/FastAPI AI Microservice on http://localhost:8080..."
    cd "$DIR/ai-service"
    if ! command -v uvicorn >/dev/null 2>&1; then
        echo "Installing FastAPI microservice dependencies..."
        python3 -m pip install -r requirements.txt || true
    fi
    python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8080 --reload
}

start_backend() {
    echo "☕ Starting Spring Boot Backend on http://localhost:8080..."
    cd "$DIR/backend"
    if ! command -v java >/dev/null 2>&1; then
        echo "⚠️ Java 17+ runtime not detected on system."
        echo "Tip: Install OpenJDK via Homebrew: brew install openjdk@17"
        echo "Falling back to Python FastAPI AI service..."
        start_ai_service
        return
    fi
    ./mvnw spring-boot:run
}

case "$MODE" in
    --frontend)
        start_frontend
        ;;
    --backend)
        start_backend
        ;;
    --ai-service)
        start_ai_service
        ;;
    --all|*)
        echo "Starting StudyMate AI full platform..."
        echo "1. Launching AI microservice on port 8080..."
        python3 -m uvicorn app.main:app --app-dir "$DIR/ai-service" --host 127.0.0.1 --port 8080 --reload > /tmp/studymate-ai.log 2>&1 &
        AI_PID=$!
        trap "echo 'Shutting down services...'; kill $AI_PID 2>/dev/null || true; exit" SIGINT SIGTERM EXIT

        echo "2. Launching React Web Application on port 5173..."
        cd "$DIR/frontend"
        npm run dev
        ;;
esac
