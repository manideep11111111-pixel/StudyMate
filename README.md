# 🎓 StudyMate AI - Virtual Study Assistant & Multi-Agent Learning Platform

**StudyMate AI** is an AI-powered, web-based personalized learning platform designed to function as a virtual study assistant for students. The system integrates **OpenAI-compatible LLMs (e.g., Groq), Multi-Agent Orchestration, Retrieval-Augmented Generation (RAG), and Learning Analytics** in a single cohesive workspace.

```
                            ┌────────────────────────┐
                            │      Student User      │
                            └───────────┬────────────┘
                                        │
                                        ▼
                   ┌─────────────────────────────────────────┐
                   │    React.js + Tailwind CSS Frontend     │
                   └────────────────────┬────────────────────┘
                                        │
                                        ▼
                   ┌─────────────────────────────────────────┐
                   │     Python FastAPI Backend (+ SQLite)   │
                   └────────────────────┬────────────────────┘
                                        │
                                        ▼
                   ┌─────────────────────────────────────────┐
                   │          AI Coordinator Agent           │
                   └──────┬─────────┬─────────┬─────────┬────┘
                          │         │         │         │
      ┌───────────────────┴──┐      │         │      ┌──┴──────────────────┐
      ▼                      ▼      │         ▼      ▼                     ▼
┌──────────────┐      ┌────────────┐│   ┌──────────┐┌──────────────┐ ┌──────────────┐
│ Tutor Agent  │      │  Planner   ││   │Quiz Agent││ PDF/RAG Agent│ │Recommendation│
│ (Explains &  │      │   Agent    ││   │ (Tests & ││(Retrieval &  │ │    Agent     │
│  Doubts)     │      │(Schedules) ││   │ Grading) ││  Summaries)  │ │ (Resources & │
└──────┬───────┘      └─────┬──────┘│   └────┬─────┘└──────┬───────┘ │ Suggestions) │
       │                    │       │        │             │         └──────┬───────┘
       │                    │   ┌───┴────────┴─────────────┴────────────────┘
       │                    │   │
       ▼                    ▼   ▼
┌────────────────────────────────────┐       ┌───────────────────────────────┐
│ OpenAI-Compatible LLM API (.env)   │ <===> │ SQLite Document Chunk Store   │
│   (Groq / OpenAI / Local / etc.)   │       │  (TF-IDF + Optional Vectors)  │
└────────────────────────────────────┘       └───────────────────────────────┘
```

---

## 🛠️ Technology Stack

- **Frontend**: React 18, Tailwind CSS, Vite, KaTeX, ReactMarkdown
- **Backend**: Single unified **Python FastAPI** service (`backend/`) with **SQLite** persistence and JWT auth
- **LLM Engine**: Any OpenAI-compatible `/chat/completions` API configured via `.env` (Groq by default, OpenAI, OpenRouter, Ollama, vLLM, etc.)

---

## ⚙️ Configuration (`.env`)

Copy `.env.example` to `.env` in the repository root and set your OpenAI-compatible API credentials (e.g. Groq):

```env
LLM_BASE_URL=https://api.groq.com/openai/v1
LLM_API_KEY=gsk_your_groq_api_key_here
LLM_MODEL=llama-3.3-70b-versatile
LLM_TEMPERATURE=0.4
```

*(Optionally set `LLM_EMBEDDING_MODEL=text-embedding-3-small` if using a provider that supports `/embeddings`; otherwise StudyMate uses lexical TF-IDF chunk retrieval automatically.)*

---

## 🚀 Quick Start Guide

### 1. Run the Python FastAPI Backend
```bash
cd backend
pip install -r requirements.txt
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8080 --reload
```

### 2. Run the Frontend (React + Tailwind CSS)
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 3. Or Use the One-Click Start Script
```bash
./start.sh
```

---

## 📡 Core REST API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `GET` | `/api/config` | Inspect active `.env` LLM configuration status (no secrets exposed) |
| `POST` | `/api/coordinator/chat` | LLM-routed multi-agent conversation & RAG endpoint |
| `POST` | `/api/documents/upload` | Upload PDF or notes and index chunks in SQLite |
| `GET` | `/api/documents` | Retrieve list of indexed study documents |
| `DELETE` | `/api/documents/{id}` | Delete document |
| `POST` | `/api/plans/generate` | Generate adaptive revision timetable via LLM |
| `POST` | `/api/quizzes/generate` | Generate multiple-choice quiz with explanations via LLM |
| `GET` | `/api/progress` | Get student study metrics, mastery bars, and recent activity |
