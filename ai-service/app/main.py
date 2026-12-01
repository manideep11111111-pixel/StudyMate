import os
import io
import re
import ssl
import json
import math
import uuid
import datetime
import urllib.error
import urllib.request
from typing import List, Optional, Dict, Any
from fastapi import FastAPI, UploadFile, File, Header, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel

from app import auth, db


def _get_ssl_context() -> ssl.SSLContext:
    try:
        import certifi  # type: ignore

        return ssl.create_default_context(cafile=certifi.where())
    except ImportError:
        pass
    for ca_path in ("/etc/ssl/cert.pem", "/etc/ssl/certs/ca-certificates.crt"):
        if os.path.exists(ca_path):
            return ssl.create_default_context(cafile=ca_path)
    return ssl.create_default_context()

app = FastAPI(
    title="StudyMate AI - Multi-Agent & RAG Intelligence Engine",
    description="Python/FastAPI microservice for specialized academic agents, SQLite persistence, and RAG processing",
    version="1.1.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.on_event("startup")
def on_startup():
    db.init_db()


# Ensure DB is initialized even when imported in tests without ASGI lifespan
db.init_db()

DEFAULT_USER_ID = "usr_guest_demo"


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
    config: Optional[Dict[str, Any]] = {}


class PlanTaskToggleRequest(BaseModel):
    taskId: str
    completed: bool


class QuizRequest(BaseModel):
    topic: str = "Computer Science"
    numQuestions: int = 5
    difficulty: str = "medium"
    config: Optional[Dict[str, Any]] = {}


class QuizSubmitRequest(BaseModel):
    studentScore: int
    correctCount: int
    totalCount: int
    topic: Optional[str] = None


class ActivityLogRequest(BaseModel):
    type: str = "pomodoro"
    title: str
    score: Optional[str] = None
    agent: Optional[str] = None
    durationMinutes: float = 0.0


class AuthLoginRequest(BaseModel):
    email: str
    password: str


class AuthRegisterRequest(BaseModel):
    name: str
    email: str
    password: str
    targetExam: Optional[str] = "Computer Science Finals"


class AuthProfileUpdateRequest(BaseModel):
    name: Optional[str] = None
    targetExam: Optional[str] = None


class AuthChangePasswordRequest(BaseModel):
    currentPassword: str
    newPassword: str


# ----------------- Vector & RAG Helpers ----------------- #
def extract_terms(text: str) -> set:
    words = re.findall(r"[a-zA-Z0-9]{3,}", text.lower())
    return set(words)


def chunk_text(text: str, chunk_size: int = 120, overlap: int = 20) -> List[str]:
    words = text.split()
    if not words:
        return ["Document contains empty content."]
    chunks = []
    step = max(1, chunk_size - overlap)
    for i in range(0, len(words), step):
        chunk = " ".join(words[i : i + chunk_size])
        if chunk.strip():
            chunks.append(chunk)
        if i + chunk_size >= len(words):
            break
    return chunks


def cosine_similarity(vec_a: List[float], vec_b: List[float]) -> float:
    if not vec_a or not vec_b or len(vec_a) != len(vec_b):
        return 0.0
    dot = sum(a * b for a, b in zip(vec_a, vec_b))
    norm_a = math.sqrt(sum(a * a for a in vec_a))
    norm_b = math.sqrt(sum(b * b for b in vec_b))
    if norm_a == 0.0 or norm_b == 0.0:
        return 0.0
    return dot / (norm_a * norm_b)


def embed_texts(
    texts: List[str],
    provider: str = "",
    gemini_key: Optional[str] = None,
    openai_key: Optional[str] = None,
) -> Optional[List[List[float]]]:
    clean_texts = [t[:6000] for t in texts if t and t.strip()]
    if not clean_texts:
        return None

    prov = (provider or "").lower()
    if prov == "openai" and openai_key:
        try:
            url = "https://api.openai.com/v1/embeddings"
            payload = json.dumps(
                {"model": "text-embedding-3-small", "input": clean_texts}
            ).encode("utf-8")
            req = urllib.request.Request(
                url,
                data=payload,
                headers={
                    "Content-Type": "application/json",
                    "Authorization": f"Bearer {openai_key}",
                },
                method="POST",
            )
            with urllib.request.urlopen(req, timeout=20, context=_get_ssl_context()) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return [item["embedding"] for item in data["data"]]
        except Exception as e:
            print(f"OpenAI Embedding Error: {e}")
            return None

    if gemini_key and prov in ("gemini", "", "undefined"):
        for model_id in ("text-embedding-004", "gemini-embedding-001"):
            try:
                url = (
                    f"https://generativelanguage.googleapis.com/v1beta/models/"
                    f"{model_id}:batchEmbedContents?key={gemini_key}"
                )
                requests_payload = [
                    {
                        "model": f"models/{model_id}",
                        "content": {"parts": [{"text": t}]},
                    }
                    for t in clean_texts
                ]
                payload = json.dumps({"requests": requests_payload}).encode("utf-8")
                req = urllib.request.Request(
                    url,
                    data=payload,
                    headers={"Content-Type": "application/json"},
                    method="POST",
                )
                with urllib.request.urlopen(req, timeout=20, context=_get_ssl_context()) as resp:
                    data = json.loads(resp.read().decode("utf-8"))
                    return [item["values"] for item in data["embeddings"]]
            except Exception as e:
                print(f"Gemini Embedding Error ({model_id}): {e}")
                continue
    return None


def search_chunks(
    document_id: Optional[str],
    query: str,
    top_k: int = 2,
    user_id: Optional[str] = None,
    provider: str = "",
    gemini_key: Optional[str] = None,
    openai_key: Optional[str] = None,
) -> List[str]:
    entries = db.get_document_entries(document_id, user_id=user_id)
    if not entries:
        return []

    # Use dense cosine similarity when chunk embeddings exist and query can be embedded
    if any(e["embedding"] for e in entries) and (gemini_key or openai_key):
        q_vecs = embed_texts(
            [query], provider=provider, gemini_key=gemini_key, openai_key=openai_key
        )
        if q_vecs and q_vecs[0]:
            q_vec = q_vecs[0]
            vec_scored = [
                (
                    cosine_similarity(q_vec, e["embedding"])
                    if e["embedding"]
                    else 0.0,
                    e["chunk"],
                )
                for e in entries
            ]
            vec_scored.sort(key=lambda x: x[0], reverse=True)
            if vec_scored and vec_scored[0][0] > 0.15:
                return [ch for _, ch in vec_scored[:top_k]]

    chunks = [e["chunk"] for e in entries]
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


# ----------------- Specialized Agent Simulators ----------------- #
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


def run_rag_agent(
    document_id: Optional[str],
    query: str,
    user_id: Optional[str] = None,
    provider: str = "",
    gemini_key: Optional[str] = None,
    openai_key: Optional[str] = None,
) -> str:
    chunks = search_chunks(
        document_id,
        query,
        top_k=2,
        user_id=user_id,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
    )
    if not chunks:
        return (
            "### 📄 Document Intelligence & Retrieval Analysis\n\n"
            "> **Retrieved Context from Uploaded Materials**:\n"
            "> *\"No uploaded documents matched yet. Upload a PDF or notes file in the RAG Documents tab for grounded citations.\"*\n\n"
            "**Contextual Answer**:\n"
            f"Once you upload course notes regarding **{query}**, I will extract vector chunks and cite exact excerpts from your files."
        )
    return (
        "### 📄 Document Intelligence & Retrieval Analysis\n\n"
        f"> **Retrieved Vector Chunk**:\n"
        f"> *\"{chunks[0]}\"*\n\n"
        "**Direct Grounded Answer**:\n"
        "Synthesizing information extracted directly from your uploaded material:\n"
        f"- The document explicitly states: {chunks[0]}\n"
        "- **Citations**: Vector Chunk #1 from indexed study document."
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


def run_progress_agent(user_id: str = DEFAULT_USER_ID) -> str:
    progress = db.get_progress(user_id)
    top_subj = max(progress["subjectMastery"], key=lambda s: s["mastery"])
    weak_subj = min(progress["subjectMastery"], key=lambda s: s["mastery"])
    return (
        "### 📊 Student Diagnostic & Mastery Report\n\n"
        "Here is your live academic performance snapshot from your database:\n"
        f"- **Quizzes Completed**: {progress['totalQuizzesTaken']} (Average: {progress['averageScore']}%)\n"
        f"- **Top Mastery**: {top_subj['subject']} ({top_subj['mastery']}% mastery)\n"
        f"- **Growth Priority**: {weak_subj['subject']} ({weak_subj['mastery']}% mastery)\n"
        f"- **Consistency**: {progress['streakDays']}-day study streak • {progress['studyHoursCompleted']}h focus time logged 🔥"
    )


# ----------------- Live LLM Callers (Multi-turn + JSON helpers) ----------------- #
def _resolve_llm_credentials(
    x_api_provider: Optional[str],
    x_gemini_key: Optional[str],
    x_openai_key: Optional[str],
    config: Optional[Dict[str, Any]] = None,
) -> tuple:
    cfg = config or {}
    gemini_key = (x_gemini_key or os.getenv("GEMINI_API_KEY") or "").strip() or None
    openai_key = (x_openai_key or os.getenv("OPENAI_API_KEY") or "").strip() or None
    provider = (x_api_provider or cfg.get("provider") or os.getenv("STUDYMATE_LLM_PROVIDER") or "").lower().strip()
    model_name = (cfg.get("model") or "").strip()
    return provider, gemini_key, openai_key, model_name


def _format_history_turns(
    history: Optional[List[Dict[str, Any]]], max_turns: int = 10
) -> List[Dict[str, str]]:
    if not history:
        return []
    turns: List[Dict[str, str]] = []
    for item in history[-max_turns:]:
        role = item.get("role")
        text = (item.get("content") or "").strip()
        if role in ("user", "assistant") and text:
            turns.append({"role": role, "content": text[:2000]})
    return turns


def call_gemini(
    agent_role: str,
    prompt: str,
    api_key: str,
    doc_context: str = "",
    model_name: str = "gemini-1.5-flash",
    history: Optional[List[Dict[str, Any]]] = None,
) -> Optional[str]:
    system_instruction = (
        f"You are the {agent_role} in StudyMate AI, an intelligent academic study assistant.\n"
        "- Be encouraging, precise, and pedagogically clear.\n"
        "- Use markdown formatting with clear headings, bullet points, and LaTeX for math ($...$ or $$...$$).\n"
    )
    if doc_context:
        system_instruction += (
            f"\n\nStudent's Uploaded Notes Context:\n\"\"\"\n{doc_context}\n\"\"\"\n"
            "Ground your answers in this material when applicable."
        )

    chosen_model = model_name if model_name and "gemini" in model_name else "gemini-2.5-flash"
    turns = _format_history_turns(history)

    contents = [
        {
            "role": "model" if t["role"] == "assistant" else "user",
            "parts": [{"text": t["content"]}],
        }
        for t in turns
    ]
    contents.append({"role": "user", "parts": [{"text": prompt}]})

    candidate_models = list(dict.fromkeys([chosen_model, "gemini-2.5-flash", "gemini-2.0-flash"]))
    ssl_ctx = _get_ssl_context()

    for model_id in candidate_models:
        try:
            url = (
                f"https://generativelanguage.googleapis.com/v1beta/models/"
                f"{model_id}:generateContent?key={api_key}"
            )
            payload = json.dumps(
                {
                    "system_instruction": {"parts": [{"text": system_instruction}]},
                    "contents": contents,
                }
            ).encode("utf-8")
            req = urllib.request.Request(
                url, data=payload, headers={"Content-Type": "application/json"}, method="POST"
            )
            with urllib.request.urlopen(req, timeout=25, context=ssl_ctx) as resp:
                data = json.loads(resp.read().decode("utf-8"))
                return data["candidates"][0]["content"]["parts"][0]["text"]
        except urllib.error.HTTPError as e:
            err_body = e.read().decode("utf-8", errors="ignore")
            print(f"Gemini REST HTTP {e.code} ({model_id}): {err_body[:250]}")
            if e.code == 404:
                continue
            return None
        except Exception as e:
            print(f"Gemini REST Error ({model_id}): {e}")
            return None
    return None


def call_openai(
    agent_role: str,
    prompt: str,
    api_key: str,
    doc_context: str = "",
    model_name: str = "gpt-4o-mini",
    history: Optional[List[Dict[str, Any]]] = None,
) -> Optional[str]:
    system_instruction = (
        f"You are the {agent_role} in StudyMate AI, an intelligent academic study assistant. "
        "Be clear, structured, and use markdown with LaTeX ($...$) where appropriate."
    )
    if doc_context:
        system_instruction += f"\n\nStudent's Uploaded Notes:\n{doc_context}"

    chosen_model = model_name if model_name and "gpt" in model_name else "gpt-4o-mini"
    turns = _format_history_turns(history)
    messages = [{"role": "system", "content": system_instruction}]
    messages.extend(turns)
    messages.append({"role": "user", "content": prompt})

    try:
        url = "https://api.openai.com/v1/chat/completions"
        payload = json.dumps({"model": chosen_model, "messages": messages}).encode("utf-8")
        req = urllib.request.Request(
            url,
            data=payload,
            headers={
                "Content-Type": "application/json",
                "Authorization": f"Bearer {api_key}",
            },
            method="POST",
        )
        with urllib.request.urlopen(req, timeout=25, context=_get_ssl_context()) as resp:
            data = json.loads(resp.read().decode("utf-8"))
            return data["choices"][0]["message"]["content"]
    except Exception as e:
        print(f"OpenAI REST Error: {e}")
        return None


def _extract_json_object(raw_text: Optional[str]) -> Optional[Dict[str, Any]]:
    if not raw_text:
        return None
    cleaned = raw_text.strip()
    fence_match = re.search(r"```(?:json)?\s*([\s\S]*?)```", cleaned)
    if fence_match:
        cleaned = fence_match.group(1).strip()
    try:
        parsed = json.loads(cleaned)
        return parsed if isinstance(parsed, dict) else None
    except Exception:
        start = cleaned.find("{")
        end = cleaned.rfind("}")
        if start != -1 and end > start:
            try:
                parsed = json.loads(cleaned[start : end + 1])
                return parsed if isinstance(parsed, dict) else None
            except Exception:
                return None
    return None


def _call_llm_text(
    agent_role: str,
    prompt: str,
    provider: str,
    gemini_key: Optional[str],
    openai_key: Optional[str],
    model_name: str,
    doc_context: str = "",
    history: Optional[List[Dict[str, Any]]] = None,
) -> tuple:
    if provider == "simulation":
        return None, ""
    if provider == "openai" and openai_key:
        out = call_openai(
            agent_role=agent_role,
            prompt=prompt,
            api_key=openai_key,
            doc_context=doc_context,
            model_name=model_name or "gpt-4o-mini",
            history=history,
        )
        return out, "OpenAI"
    if gemini_key and provider in ("gemini", "", "undefined"):
        out = call_gemini(
            agent_role=agent_role,
            prompt=prompt,
            api_key=gemini_key,
            doc_context=doc_context,
            model_name=model_name or "gemini-1.5-flash",
            history=history,
        )
        return out, "Gemini"
    return None, ""


def resolve_user_id(authorization: Optional[str]) -> str:
    if not authorization:
        raise HTTPException(status_code=401, detail="Authentication required.")
    if not authorization.startswith("Bearer "):
        raise HTTPException(status_code=401, detail="Invalid authorization scheme.")
    token = authorization[7:].strip()
    payload = auth.verify_access_token(token)
    if not payload:
        raise HTTPException(status_code=401, detail="Invalid or expired access token.")
    user = db.get_user_by_id(payload["sub"])
    if not user:
        raise HTTPException(status_code=401, detail="Account no longer exists.")
    return payload["sub"]


def _with_token(user: Dict[str, Any]) -> Dict[str, Any]:
    return {
        **user,
        "token": auth.create_access_token(user["id"], user["email"]),
    }


# ----------------- API Endpoints ----------------- #
@app.get("/health")
def health():
    docs = db.list_documents()
    return {
        "status": "ok",
        "service": "StudyMate AI Microservice",
        "database": "SQLite",
        "indexed_documents": len(docs),
    }


@app.post("/api/auth/login")
def login(req: AuthLoginRequest):
    email = req.email.strip().lower()
    if not email or not req.password:
        raise HTTPException(status_code=400, detail="Email and password are required.")

    try:
        user = db.authenticate_user(email, req.password)
    except ValueError as err:
        raise HTTPException(status_code=401, detail=str(err))

    if not user:
        raise HTTPException(status_code=401, detail="Invalid email or password.")

    return _with_token(user)


@app.post("/api/auth/register")
def register(req: AuthRegisterRequest):
    email = req.email.strip().lower()
    name = req.name.strip()
    if not name or not email or not req.password:
        raise HTTPException(status_code=400, detail="Name, email, and password are required.")
    if "@" not in email or "." not in email.split("@")[-1]:
        raise HTTPException(status_code=400, detail="Please enter a valid email address.")
    if len(req.password) < 6:
        raise HTTPException(status_code=400, detail="Password must be at least 6 characters long.")

    existing = db.get_user_by_email(email)
    if existing:
        raise HTTPException(status_code=409, detail="An account with this email already exists.")

    created = db.create_user(
        name=name,
        email=email,
        password=req.password,
        target_exam=req.targetExam or "Computer Science Finals",
    )
    return _with_token(created)


@app.post("/api/auth/demo")
def demo_login():
    user = db.get_user_by_id(DEFAULT_USER_ID)
    if not user:
        db.init_db()
        user = db.get_user_by_id(DEFAULT_USER_ID)
    return _with_token(user)


@app.get("/api/auth/me")
def get_me(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    user = db.get_user_by_id(user_id)
    if not user:
        raise HTTPException(status_code=404, detail="User not found.")
    return user


@app.patch("/api/auth/profile")
def update_profile(
    req: AuthProfileUpdateRequest, authorization: Optional[str] = Header(None)
):
    user_id = resolve_user_id(authorization)
    updated = db.update_user_profile(
        user_id=user_id, name=req.name, target_exam=req.targetExam
    )
    if not updated:
        raise HTTPException(status_code=404, detail="User not found.")
    return updated


@app.post("/api/auth/change-password")
def change_password(
    req: AuthChangePasswordRequest, authorization: Optional[str] = Header(None)
):
    user_id = resolve_user_id(authorization)
    if not req.currentPassword or not req.newPassword:
        raise HTTPException(status_code=400, detail="Current and new passwords are required.")
    if len(req.newPassword) < 6:
        raise HTTPException(status_code=400, detail="New password must be at least 6 characters long.")
    try:
        ok = db.change_user_password(user_id, req.currentPassword, req.newPassword)
    except ValueError as err:
        raise HTTPException(status_code=401, detail=str(err))
    if not ok:
        raise HTTPException(status_code=404, detail="User not found.")
    return {"status": "password_updated"}


@app.get("/api/coordinator/history")
def get_chat_history(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    return db.get_chat_history(user_id)


@app.delete("/api/coordinator/history")
def clear_chat_history(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    deleted = db.clear_chat_history(user_id)
    return {"status": "cleared", "deletedCount": deleted}


@app.post("/api/coordinator/chat")
async def chat(
    req: ChatRequest,
    authorization: Optional[str] = Header(None),
    x_api_provider: Optional[str] = Header(None),
    x_gemini_key: Optional[str] = Header(None),
    x_openai_key: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    msg = req.message.lower().strip()
    now_str = datetime.datetime.now().strftime("%I:%M %p")

    provider, gemini_key, openai_key, model_name = _resolve_llm_credentials(
        x_api_provider, x_gemini_key, x_openai_key, req.config
    )

    # Load prior conversation turns for multi-turn memory before saving current turn
    prior_history = db.get_chat_history(user_id, limit=10) or req.history or []

    # Persist incoming user message
    db.save_chat_message(
        user_id=user_id,
        role="user",
        content=req.message.strip(),
        document_id=req.documentId,
        timestamp=now_str,
    )

    # 1. Handle common greetings warmly
    greetings = {
        "hi",
        "hello",
        "hey",
        "hola",
        "greetings",
        "good morning",
        "good evening",
        "howdy",
    }
    if msg in greetings or any(msg.startswith(g + " ") for g in ["hi", "hello", "hey"]):
        reply_content = (
            "👋 **Hello! Welcome to StudyMate AI.**\n\n"
            "I am your personalized academic assistant. How can I assist you with your studies today?\n"
            "- 🧠 **Ask a doubt** (e.g., *Explain Dijkstra's algorithm* or *What is ACID in DBMS?*)\n"
            "- 📅 **Create a timetable** (e.g., *Generate a 14-day study plan for finals*)\n"
            "- 🎯 **Practice quizzes** (e.g., *Quiz me on Operating System Deadlocks*)\n"
            "- 📄 **Upload notes / PDFs** in the **RAG Documents** tab to ask questions based on your lecture slides!"
        )
        db.save_chat_message(
            user_id=user_id,
            role="assistant",
            agent="COORDINATOR",
            delegated_to="COORDINATOR",
            delegation_reason="Welcome & Intent Discovery",
            coordinator_note="Greeting recognized. Awaiting student learning request.",
            content=reply_content,
            timestamp=now_str,
        )
        return {
            "agent": "COORDINATOR",
            "delegationReason": "Welcome & Intent Discovery",
            "content": reply_content,
            "timestamp": now_str,
            "coordinatorNote": "Greeting recognized. Awaiting student learning request.",
        }

    # 2. Determine agent delegation
    if any(k in msg for k in ["plan", "schedule", "timetable", "exam", "calendar"]):
        agent = "PLANNER"
        reason = "Personalized schedule generation & academic time management"
        fallback_content = run_planner_agent(req.message)
    elif any(k in msg for k in ["quiz", "test", "mcq", "question", "practice"]):
        agent = "QUIZ"
        reason = "Assessment generation, answer evaluation & knowledge retention"
        fallback_content = run_quiz_agent(req.message)
    elif req.documentId or any(
        k in msg for k in ["pdf", "document", "notes", "summary", "lecture"]
    ):
        agent = "RAG"
        reason = "Vector similarity retrieval over uploaded study materials"
        fallback_content = run_rag_agent(
            req.documentId,
            req.message,
            user_id=user_id,
            provider=provider,
            gemini_key=gemini_key,
            openai_key=openai_key,
        )
    elif any(k in msg for k in ["recommend", "resource", "video", "book", "learn next"]):
        agent = "RECOMMENDATION"
        reason = "Resource discovery, textbooks & problem set curation"
        fallback_content = run_recommendation_agent(req.message)
    elif any(k in msg for k in ["progress", "analytics", "score", "weakness", "streak"]):
        agent = "PROGRESS"
        reason = "Performance tracking, mastery analytics & diagnostics"
        fallback_content = run_progress_agent(user_id)
    else:
        agent = "TUTOR"
        reason = "Concept explanation, doubts resolution, and intuitive breakdown"
        fallback_content = run_tutor_agent(req.message)

    content = fallback_content

    # 3. Retrieve RAG context (using semantic embeddings if available) and call live LLM with memory
    doc_context = ""
    if req.documentId or agent == "RAG":
        chunks = search_chunks(
            req.documentId,
            req.message,
            top_k=3,
            user_id=user_id,
            provider=provider,
            gemini_key=gemini_key,
            openai_key=openai_key,
        )
        if chunks:
            doc_context = "\n---\n".join(chunks)

    live_content, used_provider = _call_llm_text(
        agent_role=f"{agent} Agent",
        prompt=req.message,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
        model_name=model_name,
        doc_context=doc_context,
        history=prior_history,
    )
    if live_content and live_content.strip():
        content = live_content
        reason = f"Live {used_provider} • {reason}"
    elif provider == "gemini" and not gemini_key:
        reason = f"Simulator Fallback (No Gemini key in Settings) • {reason}"
    elif provider == "openai" and not openai_key:
        reason = f"Simulator Fallback (No OpenAI key in Settings) • {reason}"
    elif provider in ("gemini", "openai"):
        reason = f"Simulator Fallback ({provider.title()} API call failed — check key/model) • {reason}"

    note = f"Coordinator analyzed student prompt -> Routed to specialized {agent} Agent."

    db.save_chat_message(
        user_id=user_id,
        role="assistant",
        agent="COORDINATOR",
        delegated_to=agent,
        delegation_reason=reason,
        coordinator_note=note,
        content=content,
        document_id=req.documentId,
        timestamp=now_str,
    )
    db.log_activity(
        user_id=user_id,
        act_type="chat",
        title=f"{agent.title()} Session: {req.message[:42]}",
        agent=f"{agent.title()} Agent",
        duration_minutes=5.0,
    )

    return {
        "agent": agent,
        "delegationReason": reason,
        "content": content,
        "timestamp": now_str,
        "coordinatorNote": note,
    }


@app.post("/api/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(None),
    x_api_provider: Optional[str] = Header(None),
    x_gemini_key: Optional[str] = Header(None),
    x_openai_key: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    provider, gemini_key, openai_key, _ = _resolve_llm_credentials(
        x_api_provider, x_gemini_key, x_openai_key
    )
    doc_id = f"doc_{uuid.uuid4().hex[:8]}"
    content_bytes = await file.read()
    text = ""

    if file.filename and file.filename.lower().endswith(".pdf"):
        try:
            import pypdf

            reader = pypdf.PdfReader(io.BytesIO(content_bytes))
            text = "\n".join([page.extract_text() or "" for page in reader.pages])
        except Exception:
            text = content_bytes.decode("utf-8", errors="ignore")
    else:
        text = content_bytes.decode("utf-8", errors="ignore")

    chunks = chunk_text(text, chunk_size=120)
    embeddings = None
    if provider != "simulation" and (gemini_key or openai_key):
        embeddings = embed_texts(
            chunks,
            provider=provider,
            gemini_key=gemini_key,
            openai_key=openai_key,
        )

    size_str = f"{len(content_bytes) / 1024:.1f} KB"
    return db.save_document(
        user_id=user_id,
        name=file.filename or "untitled.txt",
        size=size_str,
        chunks=chunks,
        doc_id=doc_id,
        embeddings=embeddings,
    )


@app.get("/api/documents")
def get_documents(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    return db.list_documents(user_id=user_id)


@app.delete("/api/documents/{doc_id}")
def delete_document(doc_id: str, authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    db.delete_document(doc_id, user_id=user_id)
    return {"status": "deleted", "id": doc_id}


def _generate_quiz_with_llm(
    topic: str,
    num_questions: int,
    difficulty: str,
    provider: str,
    gemini_key: Optional[str],
    openai_key: Optional[str],
    model_name: str,
    doc_context: str = "",
) -> Optional[List[Dict[str, Any]]]:
    prompt = (
        f"Generate exactly {num_questions} multiple-choice questions on the topic '{topic}' "
        f"at '{difficulty}' difficulty.\n"
        "Return ONLY valid JSON matching this schema (no extra prose):\n"
        '{"questions": [{"id": 1, "question": "...", "options": ["A", "B", "C", "D"], '
        '"correctAnswer": 0, "explanation": "..."}]}\n'
        "Rules: options must have 4 strings; correctAnswer must be an integer index 0..3."
    )
    raw, _ = _call_llm_text(
        agent_role="Quiz Agent",
        prompt=prompt,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
        model_name=model_name,
        doc_context=doc_context,
    )
    parsed = _extract_json_object(raw)
    if not parsed or not isinstance(parsed.get("questions"), list):
        return None

    validated: List[Dict[str, Any]] = []
    for idx, q in enumerate(parsed["questions"][:num_questions], start=1):
        if not isinstance(q, dict):
            continue
        q_text = str(q.get("question") or "").strip()
        opts = q.get("options")
        correct = q.get("correctAnswer")
        expl = str(q.get("explanation") or "").strip()
        if (
            q_text
            and isinstance(opts, list)
            and len(opts) == 4
            and isinstance(correct, int)
            and 0 <= correct <= 3
        ):
            validated.append(
                {
                    "id": idx,
                    "question": q_text,
                    "options": [str(o) for o in opts],
                    "correctAnswer": correct,
                    "explanation": expl or "Review the core concept behind this question.",
                }
            )
    return validated if validated else None


@app.post("/api/quizzes/generate")
def generate_quiz(
    req: QuizRequest,
    authorization: Optional[str] = Header(None),
    x_api_provider: Optional[str] = Header(None),
    x_gemini_key: Optional[str] = Header(None),
    x_openai_key: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    topic = req.topic or "Computer Science Core"
    count = max(1, min(req.numQuestions, 10))
    provider, gemini_key, openai_key, model_name = _resolve_llm_credentials(
        x_api_provider, x_gemini_key, x_openai_key, req.config
    )

    doc_chunks = search_chunks(
        None,
        topic,
        top_k=2,
        user_id=user_id,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
    )
    doc_context = "\n---\n".join(doc_chunks) if doc_chunks else ""

    questions = _generate_quiz_with_llm(
        topic=topic,
        num_questions=count,
        difficulty=req.difficulty,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
        model_name=model_name,
        doc_context=doc_context,
    )

    if not questions:
        questions = [
            {
                "id": 1,
                "question": f"In {topic}, what is the main characteristic of a Deterministic Finite Automaton (DFA)?",
                "options": [
                    "It allows epsilon transitions between states",
                    "For each state and input symbol, there is exactly one unique transition",
                    "It operates non-deterministically using unbounded threads",
                    "It uses an auxiliary infinite stack for memory storage",
                ],
                "correctAnswer": 1,
                "explanation": "A DFA requires exactly one deterministic transition for every state-symbol pair with no epsilon moves.",
            },
            {
                "id": 2,
                "question": "Which algorithm offers optimal worst-case time complexity of O(N log N)?",
                "options": ["Quick Sort", "Merge Sort", "Bubble Sort", "Insertion Sort"],
                "correctAnswer": 1,
                "explanation": "Merge Sort consistently halves the input and merges in linear time, guaranteeing O(N log N).",
            },
            {
                "id": 3,
                "question": "What does the ACID 'I' property guarantee in database transactions?",
                "options": [
                    "Immediate Consistency",
                    "Isolation (concurrent executions produce serial-equivalent outcomes)",
                    "Indexing optimization",
                    "Immutable record creation",
                ],
                "correctAnswer": 1,
                "explanation": "Isolation ensures transactions execute without observing each other's intermediate uncommitted states.",
            },
            {
                "id": 4,
                "question": "What is the primary function of the Translation Lookaside Buffer (TLB)?",
                "options": [
                    "A hardware cache for virtual-to-physical address translations",
                    "An operating system spooler for printer jobs",
                    "A network packet router",
                    "A disk partition manager",
                ],
                "correctAnswer": 0,
                "explanation": "The TLB caches recent virtual page to physical frame translations to accelerate memory access.",
            },
            {
                "id": 5,
                "question": "Which protocol provides reliable, connection-oriented byte streaming at Layer 4?",
                "options": ["UDP", "IP", "TCP", "HTTP"],
                "correctAnswer": 2,
                "explanation": "TCP guarantees reliable, ordered delivery of streams between applications.",
            },
        ][: min(count, 5)]

    return db.save_quiz(
        user_id=user_id,
        topic=topic,
        difficulty=req.difficulty,
        questions=questions,
    )


@app.get("/api/quizzes")
def get_quizzes(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    return db.list_quizzes(user_id)


@app.post("/api/quizzes/{quiz_id}/submit")
def submit_quiz(
    quiz_id: str, req: QuizSubmitRequest, authorization: Optional[str] = Header(None)
):
    user_id = resolve_user_id(authorization)
    return db.submit_quiz_score(
        quiz_id=quiz_id,
        user_id=user_id,
        score_pct=req.studentScore,
        correct_count=req.correctCount,
        total_count=req.totalCount,
        topic=req.topic,
    )


def _generate_plan_with_llm(
    subject: str,
    exam_date: str,
    available_hours: float,
    topics: str,
    provider: str,
    gemini_key: Optional[str],
    openai_key: Optional[str],
    model_name: str,
) -> Optional[List[Dict[str, Any]]]:
    prompt = (
        f"Create a structured 3-phase adaptive study plan for subject '{subject}', "
        f"target exam window '{exam_date}', daily study time {available_hours} hours, "
        f"covering topics: '{topics or 'Core fundamentals and practice'}'.\n"
        "Return ONLY valid JSON matching this schema:\n"
        '{"phases": [{"phase": "Phase 1: ...", "days": "Day 1 - 4", "focus": "...", '
        '"tasks": [{"id": "t1", "title": "...", "duration": "45 min", "completed": false}]}]}\n'
        "Include 3 phases with 3 concrete tasks each."
    )
    raw, _ = _call_llm_text(
        agent_role="Study Planner Agent",
        prompt=prompt,
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
        model_name=model_name,
    )
    parsed = _extract_json_object(raw)
    if not parsed or not isinstance(parsed.get("phases"), list):
        return None

    validated_phases: List[Dict[str, Any]] = []
    task_counter = 1
    for p in parsed["phases"][:4]:
        if not isinstance(p, dict) or not isinstance(p.get("tasks"), list):
            continue
        tasks = []
        for t in p["tasks"][:5]:
            if not isinstance(t, dict) or not t.get("title"):
                continue
            tasks.append(
                {
                    "id": str(t.get("id") or f"t{task_counter}"),
                    "title": str(t["title"]),
                    "duration": str(t.get("duration") or "45 min"),
                    "completed": bool(t.get("completed", False)),
                }
            )
            task_counter += 1
        if tasks:
            validated_phases.append(
                {
                    "phase": str(p.get("phase") or f"Phase {len(validated_phases) + 1}"),
                    "days": str(p.get("days") or "Scheduled"),
                    "focus": str(p.get("focus") or subject),
                    "tasks": tasks,
                }
            )
    return validated_phases if validated_phases else None


@app.post("/api/plans/generate")
def generate_plan(
    req: PlanRequest,
    authorization: Optional[str] = Header(None),
    x_api_provider: Optional[str] = Header(None),
    x_gemini_key: Optional[str] = Header(None),
    x_openai_key: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    provider, gemini_key, openai_key, model_name = _resolve_llm_credentials(
        x_api_provider, x_gemini_key, x_openai_key, req.config
    )

    phases = _generate_plan_with_llm(
        subject=req.subject,
        exam_date=req.examDate,
        available_hours=req.availableHours,
        topics=req.topics or "",
        provider=provider,
        gemini_key=gemini_key,
        openai_key=openai_key,
        model_name=model_name,
    )

    if not phases:
        parsed_topics = (
            [t.strip() for t in req.topics.split(",") if t.strip()]
            if req.topics
            else ["Core Syllabus Architecture", "Applied Problem Solving"]
        )
        phases = [
            {
                "phase": "Phase 1: Knowledge Ingestion & Foundations",
                "days": "Day 1 - 4",
                "focus": parsed_topics[0] if len(parsed_topics) > 0 else "Core Architecture",
                "tasks": [
                    {
                        "id": "t1",
                        "title": "Read syllabus slides and formulate chapter summary",
                        "duration": "60 min",
                        "completed": True,
                    },
                    {
                        "id": "t2",
                        "title": "Synthesize chapter formulas into cheat sheet",
                        "duration": "45 min",
                        "completed": False,
                    },
                    {
                        "id": "t3",
                        "title": "Ask Tutor Agent for doubts on edge cases",
                        "duration": "30 min",
                        "completed": False,
                    },
                ],
            },
            {
                "phase": "Phase 2: Deep Problem Drills",
                "days": "Day 5 - 9",
                "focus": parsed_topics[1] if len(parsed_topics) > 1 else "Applied Problem Solving",
                "tasks": [
                    {
                        "id": "t4",
                        "title": "Solve 15 past examination exercises",
                        "duration": "90 min",
                        "completed": False,
                    },
                    {
                        "id": "t5",
                        "title": "Code sample prototypes or trace algorithm runs",
                        "duration": "45 min",
                        "completed": False,
                    },
                    {
                        "id": "t6",
                        "title": "Run Quiz Agent practice evaluation",
                        "duration": "30 min",
                        "completed": False,
                    },
                ],
            },
            {
                "phase": "Phase 3: High-Yield Exam Simulation",
                "days": "Day 10 - 14",
                "focus": "Comprehensive Mock Review",
                "tasks": [
                    {
                        "id": "t7",
                        "title": "Timed complete mock exam simulation",
                        "duration": "120 min",
                        "completed": False,
                    },
                    {
                        "id": "t8",
                        "title": "Review Progress Dashboard to patch weakest topics",
                        "duration": "40 min",
                        "completed": False,
                    },
                    {
                        "id": "t9",
                        "title": "Final mental walkthrough and restful preparation",
                        "duration": "20 min",
                        "completed": False,
                    },
                ],
            },
        ]
    return db.save_study_plan(
        user_id=user_id,
        subject=req.subject,
        exam_date=req.examDate,
        available_hours=req.availableHours,
        phases=phases,
    )


@app.get("/api/plans/latest")
def get_latest_plan(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    plan = db.get_latest_study_plan(user_id)
    if not plan:
        raise HTTPException(status_code=404, detail="No study plan saved yet.")
    return plan


@app.patch("/api/plans/{plan_id}/tasks")
def toggle_plan_task(
    plan_id: str, req: PlanTaskToggleRequest, authorization: Optional[str] = Header(None)
):
    user_id = resolve_user_id(authorization)
    updated = db.update_study_plan_task(
        plan_id=plan_id, user_id=user_id, task_id=req.taskId, completed=req.completed
    )
    if not updated:
        raise HTTPException(status_code=404, detail="Study plan not found.")
    return updated


@app.get("/api/progress")
def get_progress(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    return db.get_progress(user_id)


@app.post("/api/progress/activity")
def log_progress_activity(
    req: ActivityLogRequest, authorization: Optional[str] = Header(None)
):
    user_id = resolve_user_id(authorization)
    return db.log_activity(
        user_id=user_id,
        act_type=req.type,
        title=req.title,
        score=req.score,
        agent=req.agent,
        duration_minutes=req.durationMinutes,
    )
