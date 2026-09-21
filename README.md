# 🎓 StudyMate AI - Virtual Study Assistant & Multi-Agent Learning Platform

**StudyMate AI** is an AI-powered, web-based personalized learning platform designed to function as a virtual study assistant for students. The system integrates **Large Language Models (LLMs), Multi-Agent Systems, Retrieval-Augmented Generation (RAG), and Learning Analytics** into a single, cohesive academic workspace.

Instead of relying on a single generic AI prompt for every task, StudyMate AI deploys a **Central Coordinator Agent** that analyzes each student inquiry and dynamically orchestrates specialized sub-agents:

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
                   │       Spring Boot / REST Backend        │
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
│     LLM Engine (Gemini / OpenAI)   │ <===> │ Vector Store (ChromaDB/FAISS) │
└────────────────────────────────────┘       │ (Document Chunks & Embeddings)│
                                             └───────────────────────────────┘
```

---

## 🤖 Specialized AI Agents

1. **Coordinator Agent**:
   - Central orchestrator that classifies user intent and routes tasks to the appropriate specialist agents before synthesizing a final, personalized response.
2. **Tutor Agent**:
   - Socratic dialogue, conceptual explanations, real-world analogies, and step-by-step mathematical/code breakdowns.
3. **Study Planner Agent**:
   - Generates adaptive, structured study timetables with daily task checklists, milestone deadlines, and integrated Pomodoro intervals.
4. **Quiz Agent**:
   - Generates interactive multiple-choice practice challenges, provides immediate answer feedback and diagnostic explanations, and records performance scores.
5. **PDF / Summary / RAG Agent**:
   - Ingests uploaded lecture notes, textbooks, and syllabi, breaks them into semantic chunks, generates vector embeddings, and answers queries grounded strictly in the student's materials with citations.
6. **Recommendation Agent**:
   - Identifies learning gaps and recommends high-yield videos, textbooks, and targeted problem sets.
7. **Progress Agent**:
   - Analyzes quiz retention, study streaks, and subject mastery levels to pinpoint weaknesses and recommend remediation.

---

## 🛠️ Technology Stack

- **Frontend**: React 18, Tailwind CSS, Vite, Lucide SVG Icons, Canvas-Confetti
- **Core Backend**: Spring Boot 3.2, Spring Data MongoDB, Apache PDFBox, REST APIs
- **Database**: MongoDB for user profiles, conversations, quizzes, study plans, and progress records
- **AI Microservice**: Python FastAPI, PyPDF, Cosine-Similarity Vector Engine, Gemini / OpenAI APIs
- **Intelligence Providers**: Google Gemini (`gemini-1.5-flash`, `gemini-2.0-flash`, `gemini-1.5-pro`), OpenAI (`gpt-4o`, `gpt-4o-mini`), or Built-in Intelligent Simulator (zero external API keys required).

---

## 🚀 Quick Start Guide

### 1. Run the Frontend (React + Tailwind CSS)
```bash
cd frontend
npm install
npm run dev
```
Open **`http://localhost:5173`** in your browser.

### 2. Run the AI Microservice (Python / FastAPI)
```bash
cd ai-service
pip install -r requirements.txt
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8080 --reload
```

### 3. Run the Spring Boot Backend (Java)
```bash
cd backend
./mvnw spring-boot:run
```
*(Requires Java 17+ installed on your system. If not installed, you can use the Python AI microservice or the built-in browser simulator).*

### 4. Or Use the One-Click Start Script
```bash
./start.sh
```

---

## 📡 Core REST API Endpoints

| Method | Endpoint | Description |
| :--- | :--- | :--- |
| `POST` | `/api/coordinator/chat` | Main multi-agent conversation & routing endpoint |
| `POST` | `/api/documents/upload` | Upload PDF or notes, generate chunks & vector embeddings |
| `GET` | `/api/documents` | Retrieve list of indexed study documents |
| `DELETE`| `/api/documents/{id}` | Delete document and remove from vector store |
| `POST` | `/api/plans/generate` | Generate adaptive revision timetable and task checklist |
| `POST` | `/api/quizzes/generate` | Generate multiple-choice quiz with rubric & explanations |
| `GET` | `/api/progress` | Get student study metrics, mastery bars, and weak topics |

---

## 🔒 Configuration & API Keys

You can configure your **Google Gemini** or **OpenAI** API keys in two ways:
1. **Directly in the Web UI**: Click the **Settings (⚙️)** icon in the top navigation bar, select your provider, paste your key, and click **Apply Configuration**.
2. **Via Environment Variables**:
   ```bash
   export GEMINI_API_KEY="your-gemini-key"
   export OPENAI_API_KEY="your-openai-key"
   export STUDYMATE_LLM_PROVIDER="gemini"
   ```
*(If no API key is provided, the platform automatically runs in high-fidelity simulator mode, ensuring complete feature availability out of the box).*
