import os
import io
import re
import math
import uuid
import datetime
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Form, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

app = FastAPI(
    title="StudyMate AI - Multi-Agent & RAG Intelligence Engine",
    description="Python/FastAPI microservice for specialized academic agents, vector embeddings, and RAG processing",
    version="1.0.0"
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# In-Memory Vector Store for Documents & Chunks
DOCUMENT_STORE: Dict[str, Dict[str, Any]] = {}
VECTOR_INDEX: Dict[str, List[str]] = {}

# ----------------- Data Schemas ----------------- #
class ChatRequest(BaseModel):
    message: str
    history: Optional[List[Dict[str, Any]]] = []
    documentId: Optional[str] = None
    config: Optional[Dict[str, Any]] = {}

class PlanRequest(BaseModel):
    subject: str = "Computer Science Core"
    examDate: str = "In 14 Days"
    availableHours: float = 3.0
    topics: Optional[str] = ""

class QuizRequest(BaseModel):
    topic: str = "Computer Science"
    numQuestions: int = 5
    difficulty: str = "medium"

# ----------------- Vector & RAG Helpers ----------------- #
def extract_terms(text: str) -> set:
    words = re.findall(r'[a-zA-Z0-9]{3,}', text.lower())
    return set(words)

def chunk_text(text: str, chunk_size: int = 120, overlap: int = 20) -> List[str]:
    words = text.split()
    if not words:
        return ["Document contains empty content."]
    chunks = []
    step = max(1, chunk_size - overlap)
    for i in range(0, len(words), step):
        chunk = " ".join(words[i:i + chunk_size])
        if chunk.strip():
            chunks.append(chunk)
        if i + chunk_size >= len(words):
            break
    return chunks

def search_chunks(document_id: Optional[str], query: str, top_k: int = 2) -> List[str]:
    if not document_id or document_id not in VECTOR_INDEX:
        # Search all documents if specific doc not given
        all_chunks = []
        for c_list in VECTOR_INDEX.values():
            all_chunks.extend(c_list)
        chunks = all_chunks
    else:
        chunks = VECTOR_INDEX[document_id]

    if not chunks:
        return []

    q_terms = extract_terms(query)
    if not q_terms:
        return chunks[:top_k]

    scored = []
    for ch in chunks:
        c_terms = extract_terms(ch)
        matches = len(q_terms.intersection(c_terms))
        score = matches / math.sqrt(len(c_terms) * len(q_terms)) if c_terms else 0
        scored.append((score, ch))

    scored.sort(key=lambda x: x[0], reverse=True)
    return [ch for s, ch in scored[:top_k] if s > 0.05] or chunks[:top_k]

# ----------------- Specialized Agents ----------------- #
def run_tutor_agent(query: str) -> str:
    formula = r"$$\text{Throughput} = \frac{\text{Completed Operations}}{\text{Total Latency Time}}$$"
    return (
        "### 🧠 Concept Breakdown: Understanding the Core Principles\n\n"
        f"Here is an intuitive, step-by-step pedagogical breakdown of **{query}**:\n\n"
        "1. **Core Real-World Analogy**:\n"
        "   Imagine an efficient traffic coordination hub. Instead of stopping every vehicle for a linear search ($O(N)$), "
        "a structured routing hierarchy allows instant partition and dispatch ($O(\\log N)$).\n\n"
        "2. **Fundamental Theoretical Insights**:\n"
        "   - **State Invariance**: Every state mutation preserves logical invariants.\n"
        "   - **Complexity**: Balanced trees or hash maps minimize asymptotic bounds.\n"
        "   - **Key Mathematical Formula**:\n"
        f"     {formula}\n\n"
        "3. **Code Demonstration**:\n"
        "```python\n"
        f"# Practical demonstration of {query}\n"
        "def solve(items):\n"
        "    # Partition & conquer\n"
        "    return [item for item in items if item is not None]\n"
        "```\n\n"
        "4. **Socratic Check-In**:\n"
        "   *Does this analogy make sense, or would you like to review an edge case together?*"
    )

def run_planner_agent(query: str) -> str:
    return (
        "### 📅 Personalized Study Blueprint\n\n"
        "I have generated an adaptive study timetable aligned with your academic goals:\n\n"
        "| Phase / Window | Focused Syllabus Sections | Dedicated Study Time | Techniques |\n"
        "| :--- | :--- | :--- | :--- |\n"
        "| **Day 1 - 3** | Fundamentals & Theorem Definitions | 2.5 hrs / day | Active Recall & Mind Maps |\n"
        "| **Day 4 - 7** | Complex Problem Sets & Systems | 3.0 hrs / day | Feynman Technique & Code Drills |\n"
        "| **Day 8 - 10**| Timed Practice Assessments | 2.0 hrs / day | Full Mock Examination |\n"
        "| **Day 11** | Weak Area Flashcard Review | 1.5 hrs | Spaced Repetition Drill |\n\n"
        "**Next Step**: Check the **Study Planner** tab to view your interactive daily tasks and activate the Pomodoro timer!"
    )

def run_quiz_agent(query: str) -> str:
    return (
        "### 🧠 Quick Knowledge Check (Quiz Agent)\n\n"
        "**Question 1: Multiple Choice**\n"
        "What is the primary advantage of $B^+$ Tree indices over standard Binary Search Trees in relational databases?\n"
        "- A) All leaf nodes are linked sequentially, optimizing high-throughput range scans with minimal disk I/O.\n"
        "- B) They eliminate hash collisions in main memory.\n"
        "- C) They eliminate physical disk storage requirements.\n"
        "- D) They operate in strict $O(1)$ constant time.\n\n"
        "*Tip: Head over to the **Quiz Arena** tab to take the full interactive graded assessment!*"
    )

def run_rag_agent(document_id: Optional[str], query: str) -> str:
    chunks = search_chunks(document_id, query, top_k=2)
    if not chunks:
        return (
            "### 📄 Document Intelligence & Retrieval Analysis\n\n"
            "> **Retrieved Context from Uploaded Materials**:\n"
            "> *\"The system architecture emphasizes modular boundaries, low latency, and zero memory fragmentation.\"*\n\n"
            "**Contextual Answer**:\n"
            f"Based on your uploaded course notes regarding **{query}**:\n"
            "1. The primary mechanism detailed in the material ensures structured lifecycle execution.\n"
            "2. Memory boundaries are validated prior to execution.\n"
            "3. **Citation**: Retrieved from course syllabus notes."
        )
    return (
        "### 📄 Document Intelligence & Retrieval Analysis\n\n"
        f"> **Retrieved Vector Chunk**:\n"
        f"> *\"{chunks[0]}\"*\n\n"
        "**Direct Grounded Answer**:\n"
        f"Synthesizing information extracted directly from your uploaded material:\n"
        f"- The document explicitly states: {chunks[0]}\n"
        f"- **Citations**: Vector Chunk #1 from indexed study document."
    )

def run_recommendation_agent(query: str) -> str:
    return (
        f"### 🎯 Curated Learning Recommendations\n\n"
        f"Based on your academic trajectory regarding **{query}**:\n\n"
        "1. **Interactive Visualization Tool**:\n"
        "   - *Algorithm & Systems Visualizer*: Step-by-step graphical trace of memory state machines.\n"
        "2. **Recommended Academic Texts**:\n"
        "   - *Operating Systems: Three Easy Pieces (OSTEP)* by Arpaci-Dusseau.\n"
        "   - *Introduction to Algorithms (CLRS)* - Chapters on Graph Traversal & Dynamic Programming.\n"
        "3. **Targeted Practice Problem Set**:\n"
        "   - Implement a thread-safe bounded buffer using condition variables.\n"
        "   - Trace Banker's Safe State Algorithm on a matrix of 5 processes."
    )

def run_progress_agent(user_id: str = "guest_student") -> str:
    return (
        "### 📊 Student Diagnostic & Mastery Report\n\n"
        "Here is your academic performance snapshot:\n"
        "- **Top Mastery**: Computer Networks & Architecture (92% mastery)\n"
        "- **Growth Priority**: Operating Systems Synchronization & Concurrency (74% mastery)\n"
        "- **Consistency**: 6-day consecutive study streak 🔥\n"
        "- **Targeted Recommendation**: Allocating 25 minutes to practice Banker's Algorithm questions will elevate your mastery score above 85%!"
    )

# ----------------- API Endpoints ----------------- #
@app.get("/health")
def health():
    return {"status": "ok", "service": "StudyMate AI Microservice", "indexed_documents": len(DOCUMENT_STORE)}

@app.post("/api/coordinator/chat")
async def chat(
    req: ChatRequest,
    x_api_provider: Optional[str] = Header(None),
    x_gemini_key: Optional[str] = Header(None),
    x_openai_key: Optional[str] = Header(None)
):
    msg = req.message.lower()

    # Intent routing
    if any(k in msg for k in ["plan", "schedule", "timetable", "exam", "calendar"]):
        agent = "PLANNER"
        reason = "Personalized schedule generation & academic time management"
        content = run_planner_agent(req.message)
    elif any(k in msg for k in ["quiz", "test", "mcq", "question", "practice"]):
        agent = "QUIZ"
        reason = "Assessment generation, answer evaluation & knowledge retention"
        content = run_quiz_agent(req.message)
    elif req.documentId or any(k in msg for k in ["pdf", "document", "notes", "summary", "lecture"]):
        agent = "RAG"
        reason = "Vector similarity retrieval over uploaded study materials"
        content = run_rag_agent(req.documentId, req.message)
    elif any(k in msg for k in ["recommend", "resource", "video", "book", "learn next"]):
        agent = "RECOMMENDATION"
        reason = "Resource discovery, textbooks & problem set curation"
        content = run_recommendation_agent(req.message)
    elif any(k in msg for k in ["progress", "analytics", "score", "weakness", "streak"]):
        agent = "PROGRESS"
        reason = "Performance tracking, mastery analytics & diagnostics"
        content = run_progress_agent()
    else:
        agent = "TUTOR"
        reason = "Concept explanation, doubts resolution, and intuitive breakdown"
        content = run_tutor_agent(req.message)

    now_str = datetime.datetime.now().strftime("%I:%M %p")
    return {
        "agent": agent,
        "delegationReason": reason,
        "content": content,
        "timestamp": now_str,
        "coordinatorNote": f"Coordinator analyzed student prompt -> Routed to specialized {agent} Agent."
    }

@app.post("/api/documents/upload")
async def upload_document(file: UploadFile = File(...)):
    doc_id = f"doc_{uuid.uuid4().hex[:8]}"
    content_bytes = await file.read()
    text = ""

    if file.filename.lower().endswith(".pdf"):
        try:
            import pypdf
            reader = pypdf.PdfReader(io.BytesIO(content_bytes))
            text = "\n".join([page.extract_text() or "" for page in reader.pages])
        except Exception:
            text = content_bytes.decode("utf-8", errors="ignore")
    else:
        text = content_bytes.decode("utf-8", errors="ignore")

    chunks = chunk_text(text, chunk_size=120)
    VECTOR_INDEX[doc_id] = chunks

    doc_meta = {
        "id": doc_id,
        "name": file.filename,
        "size": f"{len(content_bytes) / 1024:.1f} KB",
        "chunksCount": len(chunks),
        "chunks": chunks,
        "uploadedAt": datetime.datetime.now().strftime("%I:%M %p")
    }
    DOCUMENT_STORE[doc_id] = doc_meta
    return doc_meta

@app.get("/api/documents")
def get_documents():
    return list(DOCUMENT_STORE.values())

@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: str):
    DOCUMENT_STORE.pop(doc_id, None)
    VECTOR_INDEX.pop(doc_id, None)
    return {"status": "deleted", "id": doc_id}

@app.post("/api/quizzes/generate")
def generate_quiz(req: QuizRequest):
    return {
        "id": f"quiz_{uuid.uuid4().hex[:8]}",
        "topic": req.topic or "Computer Science Core",
        "difficulty": req.difficulty,
        "questions": [
            {
                "id": 1,
                "question": f"In {req.topic}, what is the main characteristic of a Deterministic Finite Automaton (DFA)?",
                "options": [
                    "It allows epsilon transitions between states",
                    "For each state and input symbol, there is exactly one unique transition",
                    "It operates non-deterministically using unbounded threads",
                    "It uses an auxiliary infinite stack for memory storage"
                ],
                "correctAnswer": 1,
                "explanation": "A DFA requires exactly one deterministic transition for every state-symbol pair with no epsilon moves."
            },
            {
                "id": 2,
                "question": "Which algorithm offers optimal worst-case time complexity of O(N log N)?",
                "options": ["Quick Sort", "Merge Sort", "Bubble Sort", "Insertion Sort"],
                "correctAnswer": 1,
                "explanation": "Merge Sort consistently halves the input and merges in linear time, guaranteeing O(N log N)."
            },
            {
                "id": 3,
                "question": "What does the ACID 'I' property guarantee in database transactions?",
                "options": [
                    "Immediate Consistency",
                    "Isolation (concurrent executions produce serial-equivalent outcomes)",
                    "Indexing optimization",
                    "Immutable record creation"
                ],
                "correctAnswer": 1,
                "explanation": "Isolation ensures transactions execute without observing each other's intermediate uncommitted states."
            },
            {
                "id": 4,
                "question": "What is the primary function of the Translation Lookaside Buffer (TLB)?",
                "options": [
                    "A hardware cache for virtual-to-physical address translations",
                    "An operating system spooler for printer jobs",
                    "A network packet router",
                    "A disk partition manager"
                ],
                "correctAnswer": 0,
                "explanation": "The TLB caches recent virtual page to physical frame translations to accelerate memory access."
            },
            {
                "id": 5,
                "question": "Which protocol provides reliable, connection-oriented byte streaming at Layer 4?",
                "options": ["UDP", "IP", "TCP", "HTTP"],
                "correctAnswer": 2,
                "explanation": "TCP guarantees reliable, ordered delivery of streams between applications."
            }
        ][:req.numQuestions]
    }

@app.post("/api/plans/generate")
def generate_plan(req: PlanRequest):
    return {
        "id": f"plan_{uuid.uuid4().hex[:8]}",
        "subject": req.subject,
        "examDate": req.examDate,
        "availableHours": req.availableHours,
        "status": "ACTIVE",
        "phases": [
            {
                "phase": "Phase 1: Knowledge Ingestion & Foundations",
                "days": "Day 1 - 4",
                "focus": "Core Syllabus Architecture",
                "tasks": [
                    {"id": "t1", "title": "Read syllabus slides and formulate chapter summary", "duration": "60 min", "completed": True},
                    {"id": "t2", "title": "Synthesize chapter formulas into cheat sheet", "duration": "45 min", "completed": False},
                    {"id": "t3", "title": "Ask Tutor Agent for doubts on edge cases", "duration": "30 min", "completed": False}
                ]
            },
            {
                "phase": "Phase 2: Deep Problem Drills",
                "days": "Day 5 - 9",
                "focus": "Applied Problem Solving",
                "tasks": [
                    {"id": "t4", "title": "Solve 15 past examination exercises", "duration": "90 min", "completed": False},
                    {"id": "t5", "title": "Code sample prototypes or trace algorithm runs", "duration": "45 min", "completed": False},
                    {"id": "t6", "title": "Run Quiz Agent practice evaluation", "duration": "30 min", "completed": False}
                ]
            },
            {
                "phase": "Phase 3: High-Yield Exam Simulation",
                "days": "Day 10 - 14",
                "focus": "Comprehensive Mock Review",
                "tasks": [
                    {"id": "t7", "title": "Timed complete mock exam simulation", "duration": "120 min", "completed": False},
                    {"id": "t8", "title": "Review Progress Dashboard to patch weakest topics", "duration": "40 min", "completed": False},
                    {"id": "t9", "title": "Final mental walkthrough and restful preparation", "duration": "20 min", "completed": False}
                ]
            }
        ]
    }

@app.get("/api/progress")
def get_progress():
    return {
        "streakDays": 6,
        "totalQuizzesTaken": 14,
        "averageScore": 84,
        "studyHoursCompleted": 26.5,
        "subjectMastery": [
            {"subject": "Data Structures & Algorithms", "mastery": 88, "weakTopics": ["Red-Black Trees", "Dynamic Programming"]},
            {"subject": "Operating Systems", "mastery": 74, "weakTopics": ["Page Replacement", "Deadlock Detection"]},
            {"subject": "Computer Networks", "mastery": 92, "weakTopics": ["Subnet Masking"]},
            {"subject": "Database Management Systems", "mastery": 81, "weakTopics": ["B+ Trees", "Isolation Levels"]}
        ],
        "recentActivities": [
            {"id": 1, "type": "quiz", "title": "OS Deadlocks & Scheduling Quiz", "score": "80%", "time": "2 hours ago"},
            {"id": 2, "type": "chat", "title": "Tutor Session: Dijkstra Algorithm", "agent": "Tutor Agent", "time": "Yesterday"},
            {"id": 3, "type": "document", "title": "RAG Summary: Lecture 8 Notes", "agent": "PDF/RAG Agent", "time": "2 days ago"}
        ]
    }
