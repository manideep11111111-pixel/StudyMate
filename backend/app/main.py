import asyncio
import datetime
import io
import json
import math
import re
import threading
import uuid
from contextlib import asynccontextmanager
from typing import Any, Dict, List, Optional

from fastapi import FastAPI, File, Header, HTTPException, UploadFile
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import StreamingResponse
from pydantic import BaseModel

from app import agents, auth, db, llm

llm.load_env_files()


@asynccontextmanager
async def lifespan(_app: FastAPI):
    llm.load_env_files()
    db.init_db()
    try:
        yield
    finally:
        db.close_pool()


app = FastAPI(
    title="StudyMate AI - Multi-Agent & RAG Backend",
    description="Unified Python/FastAPI backend for StudyMate AI with OpenAI-compatible LLM orchestration, Neon Lakebase Postgres persistence, and RAG",
    version="2.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# Ensure DB is initialized even when imported in tests without ASGI lifespan
db.init_db()

DEFAULT_USER_ID = "usr_guest_demo"
VALID_AGENTS = {
    "COORDINATOR",
    "TUTOR",
    "PLANNER",
    "QUIZ",
    "RAG",
    "RECOMMENDATION",
    "PROGRESS",
}


# ----------------- Data Schemas ----------------- #
class ChatRequest(BaseModel):
    message: str
    history: Optional[List[Dict[str, Any]]] = []
    documentId: Optional[str] = None
    sessionId: Optional[str] = None
    config: Optional[Dict[str, Any]] = {}


class CreateChatSessionRequest(BaseModel):
    title: Optional[str] = "New chat"
    documentId: Optional[str] = None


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
    return set(re.findall(r"[a-zA-Z0-9]{3,}", text.lower()))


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


def search_chunks(
    document_id: Optional[str],
    query: str,
    top_k: int = 3,
    user_id: Optional[str] = None,
    llm_cfg: Optional[llm.LLMConfig] = None,
) -> List[Dict[str, Any]]:
    entries = db.get_document_entries(document_id, user_id=user_id)
    if not entries:
        return []

    def _entry_dict(e: Dict[str, Any], fallback_idx: int, score: float) -> Dict[str, Any]:
        return {
            "index": e.get("chunkIndex", fallback_idx),
            "documentId": e.get("documentId"),
            "documentName": e.get("documentName"),
            "score": score,
            "chunk": e["chunk"],
        }

    # Use dense cosine similarity when embeddings exist and an embedding model is configured
    if any(e["embedding"] for e in entries) and llm_cfg and llm_cfg.embedding_model:
        q_vecs = llm.create_embeddings([query], llm_cfg)
        if q_vecs and q_vecs[0]:
            q_vec = q_vecs[0]
            vec_scored = [
                (
                    cosine_similarity(q_vec, e["embedding"]) if e["embedding"] else 0.0,
                    idx + 1,
                    e,
                )
                for idx, e in enumerate(entries)
            ]
            vec_scored.sort(key=lambda x: x[0], reverse=True)
            if vec_scored and vec_scored[0][0] > 0.15:
                return [
                    _entry_dict(entry, idx, score)
                    for score, idx, entry in vec_scored[:top_k]
                ]

    q_terms = extract_terms(query)
    if not q_terms:
        return [
            _entry_dict(e, idx + 1, 1.0)
            for idx, e in enumerate(entries[:top_k])
        ]

    scored = []
    for idx, e in enumerate(entries):
        ch = e["chunk"]
        c_terms = extract_terms(ch)
        matches = len(q_terms.intersection(c_terms))
        score = matches / math.sqrt(len(c_terms) * len(q_terms)) if c_terms else 0.0
        scored.append((score, idx + 1, e))

    scored.sort(key=lambda x: x[0], reverse=True)
    relevant = [
        _entry_dict(entry, idx, s)
        for s, idx, entry in scored[:top_k]
        if s > 0.05
    ]
    if relevant:
        return relevant
    return [
        _entry_dict(e, idx + 1, 0.0)
        for idx, e in enumerate(entries[:top_k])
    ]


# ----------------- LLM Agent Orchestration ----------------- #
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


def _route_request_with_llm(
    message: str,
    has_pinned_document: bool,
    cfg: llm.LLMConfig,
) -> tuple[str, str]:
    routing_system = (
        "You are the Coordinator router for StudyMate AI. "
        "Classify the student's message into exactly one specialist agent.\n"
        "Available agents:\n"
        "- COORDINATOR: greetings, introductions, or questions about how StudyMate AI works\n"
        "- TUTOR: conceptual explanations, doubts, derivations, code walkthroughs, analogies\n"
        "- PLANNER: study plans, timetables, exam prep schedules, time management\n"
        "- QUIZ: practice questions, MCQs, quizzes, self-testing\n"
        "- RAG: questions about uploaded PDFs, lecture notes, summaries, or pinned documents\n"
        "- RECOMMENDATION: book/video/article/practice resource recommendations\n"
        "- PROGRESS: student's quiz scores, mastery analytics, weak topics, or study streak\n\n"
        'Return ONLY valid JSON: {"agent": "<AGENT_NAME>", "reason": "<short 5-12 word reason>"}'
    )
    user_prompt = (
        f"Pinned document selected: {'yes' if has_pinned_document else 'no'}\n"
        f"Student message: {message}"
    )

    raw = llm.chat_completion(
        messages=[
            {"role": "system", "content": routing_system},
            {"role": "user", "content": user_prompt},
        ],
        config=cfg,
        temperature=0.0,
        max_tokens=512,
        json_mode=True,
    )
    parsed = llm.extract_json_object(raw) or {}
    agent = str(parsed.get("agent") or "").strip().upper()
    if agent not in VALID_AGENTS:
        agent = "RAG" if has_pinned_document else "TUTOR"
    reason = str(parsed.get("reason") or "").strip()
    if not reason:
        reason = f"Delegated to {agent.title()} Agent"
    return agent, reason


def _build_agent_system_prompt(
    agent: str,
    doc_context: str = "",
    progress_snapshot: Optional[Dict[str, Any]] = None,
    with_tools: bool = False,
) -> str:
    role_guidance = {
        "COORDINATOR": (
            "You are the AI Coordinator of StudyMate AI. Respond warmly to greetings and general queries, "
            "and highlight how you can help via your Tutor, Study Planner, Quiz, PDF/RAG, Recommendation, and Progress capabilities."
        ),
        "TUTOR": (
            "You are the Tutor Agent in StudyMate AI. Provide clear, step-by-step pedagogical explanations, "
            "intuitive real-world analogies, key theoretical insights, concrete code or worked examples when helpful, "
            "and end with a brief Socratic check-in question."
        ),
        "PLANNER": (
            "You are the Study Planner Agent in StudyMate AI. Build structured, actionable study timetables "
            "with clear phases, daily time blocks, active recall techniques, and suggest using the Study Planner tab for interactive tracking."
        ),
        "QUIZ": (
            "You are the Quiz Agent in StudyMate AI. Create engaging, well-calibrated practice questions with clear options "
            "and helpful explanations when appropriate, and remind the student they can also launch full graded quizzes in the Quiz Arena tab."
        ),
        "RAG": (
            "You are the PDF / RAG Agent in StudyMate AI. Ground your answer in the student's retrieved document chunks below. "
            "Cite chunk numbers (e.g. Chunk #1) when referencing evidence. If no matching document chunks are present, "
            "clearly tell the student to upload or select a document in the RAG Documents tab rather than inventing citations."
        ),
        "RECOMMENDATION": (
            "You are the Recommendation Agent in StudyMate AI. Suggest high-yield textbooks, visualizers, lectures, "
            "and targeted practice problems tailored to the student's topic and goals."
        ),
        "PROGRESS": (
            "You are the Progress Agent in StudyMate AI. Analyze the student's real performance data provided below "
            "to give an honest, motivating diagnostic summary and concrete next steps."
        ),
    }

    prompt = (
        f"{role_guidance.get(agent, role_guidance['TUTOR'])}\n\n"
        "Formatting rules:\n"
        "- Use clean GitHub-flavored Markdown with headings, lists, and tables where useful.\n"
        "- Use LaTeX math ($...$ inline and $$...$$ display) for equations and complexity notation.\n"
        "- Never invent fake citations or fake user statistics."
    )

    if with_tools:
        prompt += (
            "\n\nWorkspace Action Tools:\n"
            "- You have live tools connected to the student's StudyMate workspace:\n"
            "  * `create_study_plan`: Save a real multi-phase plan into Study Planner when asked to build a study plan/schedule.\n"
            "  * `update_study_plan_task`: Mark a task complete/incomplete on the latest plan.\n"
            "  * `reschedule_study_plan`: Adjust exam dates or daily hours on the student's active plan.\n"
            "  * `create_quiz`: Generate and save a graded interactive quiz in Quiz Arena when asked to create/start a quiz or test.\n"
            "  * `search_documents`: Run targeted searches across uploaded study documents.\n"
            "  * `get_study_progress`: Inspect real quiz scores, weak subjects, and task completion.\n"
            "- Only invoke tools when an action or live lookup is genuinely needed; for normal conceptual Q&A, answer directly.\n"
            "- After creating a quiz or study plan via a tool, summarize what was saved without dumping redundant raw JSON."
        )

    if doc_context:
        prompt += (
            "\n\nRetrieved Student Study Material Context:\n"
            f'"""\n{doc_context}\n"""'
        )
    elif agent == "RAG":
        prompt += "\n\nNo uploaded study document chunks were found for this user yet."

    if progress_snapshot is not None:
        prompt += (
            "\n\nLive Student Progress Data (from database):\n"
            f"{json.dumps(progress_snapshot, indent=2)}"
        )

    return prompt


def _generate_quiz_with_llm(
    topic: str,
    num_questions: int,
    difficulty: str,
    cfg: llm.LLMConfig,
    doc_context: str = "",
) -> List[Dict[str, Any]]:
    system_prompt = (
        "You are the Quiz Agent in StudyMate AI. Generate rigorous multiple-choice questions "
        "strictly as valid JSON without any surrounding commentary."
    )
    if doc_context:
        system_prompt += f"\n\nUse this uploaded study material when relevant:\n{doc_context}"

    user_prompt = (
        f"Generate exactly {num_questions} multiple-choice questions on the topic '{topic}' "
        f"at '{difficulty}' difficulty.\n"
        "Return ONLY valid JSON matching this exact schema:\n"
        '{"questions": [{"id": 1, "question": "...", "options": ["...", "...", "...", "..."], '
        '"correctAnswer": 0, "explanation": "..."}]}\n'
        "Rules:\n"
        f"- Exactly {num_questions} items in questions\n"
        "- options must be an array of exactly 4 distinct answer strings\n"
        "- correctAnswer must be an integer index 0, 1, 2, or 3\n"
        "- explanation must clearly explain why the correct option is right"
    )

    last_error = "LLM did not return valid quiz JSON."
    for attempt in range(2):
        raw = llm.chat_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            config=cfg,
            temperature=0.3 if attempt == 0 else 0.1,
            json_mode=True,
        )
        parsed = llm.extract_json_object(raw)
        if not parsed or not isinstance(parsed.get("questions"), list):
            last_error = "LLM response did not contain a valid 'questions' JSON list."
            continue

        validated: List[Dict[str, Any]] = []
        for idx, q in enumerate(parsed["questions"][:num_questions], start=1):
            if not isinstance(q, dict):
                continue
            q_text = str(q.get("question") or "").strip()
            opts = q.get("options")
            correct = q.get("correctAnswer")
            expl = str(q.get("explanation") or "").strip()
            if isinstance(correct, str) and correct.isdigit():
                correct = int(correct)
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
        if validated:
            return validated
        last_error = "LLM quiz JSON questions failed schema validation."

    raise llm.LLMError(last_error, status_code=502)


def _generate_plan_with_llm(
    subject: str,
    exam_date: str,
    available_hours: float,
    topics: str,
    cfg: llm.LLMConfig,
) -> List[Dict[str, Any]]:
    system_prompt = (
        "You are the Study Planner Agent in StudyMate AI. Generate realistic, personalized "
        "study roadmaps strictly as valid JSON without any surrounding commentary."
    )
    user_prompt = (
        f"Create a structured 3-phase adaptive study plan for subject '{subject}', "
        f"target exam window '{exam_date}', daily study time {available_hours} hours, "
        f"covering topics: '{topics or 'Core fundamentals and practice'}'.\n"
        "Return ONLY valid JSON matching this exact schema:\n"
        '{"phases": [{"phase": "Phase 1: ...", "days": "Day 1 - 4", "focus": "...", '
        '"tasks": [{"id": "t1", "title": "...", "duration": "45 min", "completed": false}]}]}\n'
        "Include 3 phases with 3 concrete, subject-specific tasks each."
    )

    last_error = "LLM did not return valid study plan JSON."
    for attempt in range(2):
        raw = llm.chat_completion(
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": user_prompt},
            ],
            config=cfg,
            temperature=0.3 if attempt == 0 else 0.1,
            json_mode=True,
        )
        parsed = llm.extract_json_object(raw)
        if not parsed or not isinstance(parsed.get("phases"), list):
            last_error = "LLM response did not contain a valid 'phases' JSON list."
            continue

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
        if validated_phases:
            return validated_phases
        last_error = "LLM study plan JSON phases failed schema validation."

    raise llm.LLMError(last_error, status_code=502)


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
@app.get("/api/health")
def health():
    cfg = llm.resolve_llm_config()
    return {
        "status": "ok",
        "service": "StudyMate AI Backend (Python/FastAPI)",
        "database": db.get_db_backend_label(),
        "indexed_documents": db.count_documents(),
        "llmConfigured": cfg.is_configured,
        "llmProvider": cfg.provider_label,
        "llmModel": cfg.model or None,
    }


@app.get("/api/config")
def get_llm_status():
    cfg = llm.resolve_llm_config()
    return {
        "configured": cfg.is_configured,
        "provider": cfg.provider_label,
        "baseUrl": cfg.base_url,
        "model": cfg.model,
        "hasEmbeddingModel": bool(cfg.embedding_model),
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


@app.get("/api/coordinator/sessions")
def list_chat_sessions(authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    return db.list_chat_sessions(user_id)


@app.post("/api/coordinator/sessions")
def create_chat_session(
    req: CreateChatSessionRequest,
    authorization: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    return db.create_chat_session(
        user_id=user_id,
        title=req.title or "New chat",
        document_id=req.documentId,
    )


@app.delete("/api/coordinator/sessions/{session_id}")
def delete_chat_session(
    session_id: str,
    authorization: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    deleted = db.delete_chat_session(user_id, session_id)
    if not deleted:
        raise HTTPException(status_code=404, detail="Chat session not found.")
    return {"status": "deleted", "id": session_id}


@app.get("/api/coordinator/history")
def get_chat_history(
    session_id: Optional[str] = None,
    authorization: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    return db.get_chat_history(user_id, session_id=session_id)


@app.delete("/api/coordinator/history")
def clear_chat_history(
    session_id: Optional[str] = None,
    authorization: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    deleted = db.clear_chat_history(user_id, session_id=session_id)
    return {"status": "cleared", "deletedCount": deleted}


@app.post("/api/coordinator/chat")
async def chat(
    req: ChatRequest,
    authorization: Optional[str] = Header(None),
    x_llm_base_url: Optional[str] = Header(None),
    x_llm_api_key: Optional[str] = Header(None),
    x_llm_model: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    user_text = req.message.strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    now_str = datetime.datetime.now().strftime("%I:%M %p")
    cfg = llm.resolve_llm_config(
        header_base_url=x_llm_base_url,
        header_api_key=x_llm_api_key,
        header_model=x_llm_model,
        request_config=req.config,
    )

    session_id = (req.sessionId or "").strip() or None
    prior_history = (
        db.get_chat_history(user_id, limit=10, session_id=session_id)
        if session_id
        else (req.history or [])
    )

    try:
        result = agents.run_agent_pipeline(
            user_id=user_id,
            user_text=user_text,
            prior_history=prior_history,
            document_id=req.documentId,
            cfg=cfg,
            stream=False,
            emit=lambda _ev: None,
            route_fn=_route_request_with_llm,
            build_system_prompt_fn=_build_agent_system_prompt,
            format_history_fn=_format_history_turns,
            search_chunks_fn=search_chunks,
            generate_quiz_fn=_generate_quiz_with_llm,
            generate_plan_fn=_generate_plan_with_llm,
        )
    except llm.LLMError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

    agent = result["agent"]
    reason = result["delegationReason"]
    note = result["coordinatorNote"]
    reply_content = result["content"]
    steps = result["steps"]
    artifacts = result["artifacts"]

    session_obj, saved_assistant = db.save_chat_turn(
        user_id=user_id,
        user_content=user_text,
        assistant_content=reply_content,
        delegated_to=agent,
        delegation_reason=reason,
        coordinator_note=note,
        document_id=req.documentId,
        session_id=session_id,
        timestamp=now_str,
        steps=steps,
        artifacts=artifacts,
        activity_title=f"{agent.title()} Session: {user_text[:42]}",
        activity_agent=f"{agent.title()} Agent",
    )

    return {
        "sessionId": session_obj["id"],
        "session": session_obj,
        "agent": agent,
        "delegationReason": reason,
        "content": reply_content,
        "steps": steps,
        "artifacts": artifacts,
        "timestamp": now_str,
        "coordinatorNote": note,
    }


@app.post("/api/coordinator/chat/stream")
async def chat_stream(
    req: ChatRequest,
    authorization: Optional[str] = Header(None),
    x_llm_base_url: Optional[str] = Header(None),
    x_llm_api_key: Optional[str] = Header(None),
    x_llm_model: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    user_text = req.message.strip()
    if not user_text:
        raise HTTPException(status_code=400, detail="Message cannot be empty.")

    cfg = llm.resolve_llm_config(
        header_base_url=x_llm_base_url,
        header_api_key=x_llm_api_key,
        header_model=x_llm_model,
        request_config=req.config,
    )
    if not cfg.api_key:
        raise HTTPException(
            status_code=503,
            detail="LLM_API_KEY is not configured. Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in your .env file.",
        )
    if not cfg.model:
        raise HTTPException(
            status_code=503,
            detail="LLM_MODEL is not configured. Set LLM_MODEL in your .env file (e.g. llama-3.3-70b-versatile).",
        )

    now_str = datetime.datetime.now().strftime("%I:%M %p")
    session_id = (req.sessionId or "").strip() or None
    prior_history = (
        db.get_chat_history(user_id, limit=10, session_id=session_id)
        if session_id
        else (req.history or [])
    )

    loop = asyncio.get_running_loop()
    queue: asyncio.Queue[Optional[Dict[str, Any]]] = asyncio.Queue()

    def emit(event: Dict[str, Any]) -> None:
        loop.call_soon_threadsafe(queue.put_nowait, event)

    def worker() -> None:
        nonlocal session_id
        try:
            result = agents.run_agent_pipeline(
                user_id=user_id,
                user_text=user_text,
                prior_history=prior_history,
                document_id=req.documentId,
                cfg=cfg,
                stream=True,
                emit=emit,
                route_fn=_route_request_with_llm,
                build_system_prompt_fn=_build_agent_system_prompt,
                format_history_fn=_format_history_turns,
                search_chunks_fn=search_chunks,
                generate_quiz_fn=_generate_quiz_with_llm,
                generate_plan_fn=_generate_plan_with_llm,
            )

            session_obj, saved_assistant = db.save_chat_turn(
                user_id=user_id,
                user_content=user_text,
                assistant_content=result["content"],
                delegated_to=result["agent"],
                delegation_reason=result["delegationReason"],
                coordinator_note=result["coordinatorNote"],
                document_id=req.documentId,
                session_id=session_id,
                timestamp=now_str,
                steps=result["steps"],
                artifacts=result["artifacts"],
                activity_title=f"{result['agent'].title()} Session: {user_text[:42]}",
                activity_agent=f"{result['agent'].title()} Agent",
            )
            emit(
                {
                    "type": "done",
                    "sessionId": session_obj["id"],
                    "session": session_obj,
                    "message": saved_assistant,
                }
            )
        except llm.LLMError as exc:
            emit({"type": "error", "detail": exc.message, "statusCode": exc.status_code})
        except Exception as exc:
            emit({"type": "error", "detail": f"Agent execution error: {exc}", "statusCode": 500})
        finally:
            loop.call_soon_threadsafe(queue.put_nowait, None)

    threading.Thread(target=worker, daemon=True).start()

    async def event_stream():
        while True:
            item = await queue.get()
            if item is None:
                break
            yield f"data: {json.dumps(item)}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "Connection": "keep-alive",
            "X-Accel-Buffering": "no",
        },
    )


@app.post("/api/documents/upload")
async def upload_document(
    file: UploadFile = File(...),
    authorization: Optional[str] = Header(None),
    x_llm_base_url: Optional[str] = Header(None),
    x_llm_api_key: Optional[str] = Header(None),
    x_llm_model: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    cfg = llm.resolve_llm_config(
        header_base_url=x_llm_base_url,
        header_api_key=x_llm_api_key,
        header_model=x_llm_model,
    )
    doc_id = f"doc_{uuid.uuid4().hex[:8]}"
    content_bytes = await file.read()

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
    embeddings = llm.create_embeddings(chunks, cfg)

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


@app.post("/api/quizzes/generate")
def generate_quiz(
    req: QuizRequest,
    authorization: Optional[str] = Header(None),
    x_llm_base_url: Optional[str] = Header(None),
    x_llm_api_key: Optional[str] = Header(None),
    x_llm_model: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    topic = req.topic or "Computer Science Core"
    count = max(1, min(req.numQuestions, 10))
    cfg = llm.resolve_llm_config(
        header_base_url=x_llm_base_url,
        header_api_key=x_llm_api_key,
        header_model=x_llm_model,
        request_config=req.config,
    )

    hits = search_chunks(None, topic, top_k=2, user_id=user_id, llm_cfg=cfg)
    doc_context = "\n---\n".join(h["chunk"] for h in hits) if hits else ""

    try:
        questions = _generate_quiz_with_llm(
            topic=topic,
            num_questions=count,
            difficulty=req.difficulty,
            cfg=cfg,
            doc_context=doc_context,
        )
    except llm.LLMError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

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


@app.get("/api/quizzes/{quiz_id}")
def get_quiz(quiz_id: str, authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    quiz = db.get_quiz_by_id(quiz_id, user_id)
    if not quiz:
        raise HTTPException(status_code=404, detail="Quiz not found.")
    return quiz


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


@app.post("/api/plans/generate")
def generate_plan(
    req: PlanRequest,
    authorization: Optional[str] = Header(None),
    x_llm_base_url: Optional[str] = Header(None),
    x_llm_api_key: Optional[str] = Header(None),
    x_llm_model: Optional[str] = Header(None),
):
    user_id = resolve_user_id(authorization)
    cfg = llm.resolve_llm_config(
        header_base_url=x_llm_base_url,
        header_api_key=x_llm_api_key,
        header_model=x_llm_model,
        request_config=req.config,
    )

    try:
        phases = _generate_plan_with_llm(
            subject=req.subject,
            exam_date=req.examDate,
            available_hours=req.availableHours,
            topics=req.topics or "",
            cfg=cfg,
        )
    except llm.LLMError as exc:
        raise HTTPException(status_code=exc.status_code, detail=exc.message)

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


@app.get("/api/plans/{plan_id}")
def get_plan(plan_id: str, authorization: Optional[str] = Header(None)):
    user_id = resolve_user_id(authorization)
    plan = db.get_study_plan_by_id(plan_id, user_id)
    if not plan:
        raise HTTPException(status_code=404, detail="Study plan not found.")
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
