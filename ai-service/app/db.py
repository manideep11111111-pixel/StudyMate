import os
import json
import uuid
import hmac
import hashlib
import sqlite3
import datetime
from typing import Any, Dict, List, Optional

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "data", "studymate.db")
DB_PATH = os.getenv("STUDYMATE_DB_PATH", DEFAULT_DB_PATH)


def get_connection() -> sqlite3.Connection:
    os.makedirs(os.path.dirname(DB_PATH), exist_ok=True)
    conn = sqlite3.connect(DB_PATH, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    return conn


def hash_password(password: str, salt: Optional[str] = None) -> str:
    salt_hex = salt or uuid.uuid4().hex
    digest = hashlib.pbkdf2_hmac(
        "sha256", password.encode("utf-8"), salt_hex.encode("utf-8"), 120_000
    ).hex()
    return f"{salt_hex}${digest}"


def verify_password(password: str, stored_hash: str) -> bool:
    if not stored_hash or "$" not in stored_hash:
        return False
    salt_hex, _ = stored_hash.split("$", 1)
    expected = hash_password(password, salt_hex)
    return hmac.compare_digest(expected, stored_hash)


def _now_iso() -> str:
    return datetime.datetime.now().isoformat(timespec="seconds")


def _today_str() -> str:
    return datetime.date.today().isoformat()


def init_db() -> None:
    with get_connection() as conn:
        conn.executescript(
            """
            CREATE TABLE IF NOT EXISTS users (
                id TEXT PRIMARY KEY,
                name TEXT NOT NULL,
                email TEXT UNIQUE NOT NULL,
                password_hash TEXT NOT NULL,
                target_exam TEXT NOT NULL DEFAULT 'Computer Science Core',
                role TEXT NOT NULL DEFAULT 'student',
                initials TEXT NOT NULL,
                avatar_bg TEXT NOT NULL DEFAULT 'from-indigo-600 to-purple-600',
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                size TEXT NOT NULL,
                chunks_count INTEGER NOT NULL,
                chunks_json TEXT NOT NULL,
                embeddings_json TEXT,
                uploaded_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                role TEXT NOT NULL,
                agent TEXT,
                delegated_to TEXT,
                delegation_reason TEXT,
                coordinator_note TEXT,
                content TEXT NOT NULL,
                document_id TEXT,
                timestamp TEXT NOT NULL,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS quizzes (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                topic TEXT NOT NULL,
                difficulty TEXT NOT NULL,
                questions_json TEXT NOT NULL,
                student_score INTEGER,
                correct_count INTEGER,
                total_count INTEGER,
                created_at TEXT NOT NULL,
                submitted_at TEXT
            );

            CREATE TABLE IF NOT EXISTS study_plans (
                id TEXT PRIMARY KEY,
                user_id TEXT NOT NULL,
                subject TEXT NOT NULL,
                exam_date TEXT NOT NULL,
                available_hours REAL NOT NULL,
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                phases_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS activities (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                user_id TEXT NOT NULL,
                type TEXT NOT NULL,
                title TEXT NOT NULL,
                score TEXT,
                agent TEXT,
                duration_minutes REAL DEFAULT 0,
                created_at TEXT NOT NULL
            );

            CREATE TABLE IF NOT EXISTS user_stats (
                user_id TEXT PRIMARY KEY,
                streak_days INTEGER NOT NULL DEFAULT 1,
                study_hours_completed REAL NOT NULL DEFAULT 0,
                last_active_date TEXT NOT NULL
            );

            CREATE INDEX IF NOT EXISTS idx_docs_user ON documents(user_id);
            CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_quizzes_user ON quizzes(user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_plans_user ON study_plans(user_id, created_at);
            CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id, created_at);
            """
        )

        # Migrate existing documents table if embeddings_json column is missing
        cols = [
            r["name"]
            for r in conn.execute("PRAGMA table_info(documents)").fetchall()
        ]
        if "embeddings_json" not in cols:
            conn.execute("ALTER TABLE documents ADD COLUMN embeddings_json TEXT")

        # Seed default demo student account if absent
        demo = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("alex.chen@university.edu",)
        ).fetchone()
        if not demo:
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, target_exam, role, initials, avatar_bg, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    "usr_guest_demo",
                    "Alex Chen",
                    "alex.chen@university.edu",
                    hash_password("password123"),
                    "Computer Systems & OS Finals",
                    "student",
                    "AC",
                    "from-emerald-500 to-teal-600",
                    _now_iso(),
                ),
            )
            _ensure_user_stats(conn, "usr_guest_demo", default_streak=6, default_hours=26.5)


def _ensure_user_stats(
    conn: sqlite3.Connection,
    user_id: str,
    default_streak: int = 1,
    default_hours: float = 0.0,
) -> None:
    row = conn.execute(
        "SELECT user_id FROM user_stats WHERE user_id = ?", (user_id,)
    ).fetchone()
    if not row:
        conn.execute(
            """
            INSERT INTO user_stats (user_id, streak_days, study_hours_completed, last_active_date)
            VALUES (?, ?, ?, ?)
            """,
            (user_id, default_streak, default_hours, _today_str()),
        )


def _touch_streak(conn: sqlite3.Connection, user_id: str) -> None:
    _ensure_user_stats(conn, user_id)
    row = conn.execute(
        "SELECT streak_days, last_active_date FROM user_stats WHERE user_id = ?",
        (user_id,),
    ).fetchone()
    today = datetime.date.today()
    last_date = datetime.date.fromisoformat(row["last_active_date"])
    if last_date == today:
        return
    delta = (today - last_date).days
    new_streak = row["streak_days"] + 1 if delta == 1 else 1
    conn.execute(
        "UPDATE user_stats SET streak_days = ?, last_active_date = ? WHERE user_id = ?",
        (new_streak, today.isoformat(), user_id),
    )


def _serialize_user(row: sqlite3.Row) -> Dict[str, Any]:
    return {
        "id": row["id"],
        "name": row["name"],
        "email": row["email"],
        "targetExam": row["target_exam"],
        "role": row["role"],
        "initials": row["initials"],
        "avatarBg": row["avatar_bg"],
        "createdAt": row["created_at"],
    }


# ----------------- Users ----------------- #
def get_user_by_email(email: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (email.strip().lower(),)
        ).fetchone()
        return dict(row) if row else None


def get_user_by_id(user_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _serialize_user(row) if row else None


def create_user(
    name: str,
    email: str,
    password: str,
    target_exam: str = "Computer Science Finals",
    avatar_bg: str = "from-pink-600 to-purple-600",
) -> Dict[str, Any]:
    clean_email = email.strip().lower()
    clean_name = name.strip() or clean_email.split("@")[0].replace(".", " ").title()
    initials = "".join([n[0] for n in clean_name.split() if n]).upper()[:2] or "ST"
    user_id = f"usr_{uuid.uuid4().hex[:8]}"
    created_at = _now_iso()

    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO users (id, name, email, password_hash, target_exam, role, initials, avatar_bg, created_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_id,
                clean_name,
                clean_email,
                hash_password(password),
                target_exam or "Computer Science Finals",
                "student",
                initials,
                avatar_bg,
                created_at,
            ),
        )
        _ensure_user_stats(conn, user_id, default_streak=1, default_hours=0.0)
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _serialize_user(row)


def authenticate_user(email: str, password: str) -> Optional[Dict[str, Any]]:
    clean_email = email.strip().lower()
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM users WHERE email = ?", (clean_email,)
        ).fetchone()
        if not row:
            return None
        if not verify_password(password, row["password_hash"]):
            raise ValueError("Invalid email or password.")
        _touch_streak(conn, row["id"])
        return _serialize_user(row)


def update_user_profile(
    user_id: str, name: Optional[str] = None, target_exam: Optional[str] = None
) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            return None
        new_name = name.strip() if name and name.strip() else row["name"]
        new_exam = (
            target_exam.strip()
            if target_exam and target_exam.strip()
            else row["target_exam"]
        )
        initials = (
            "".join([n[0] for n in new_name.split() if n]).upper()[:2]
            or row["initials"]
        )
        conn.execute(
            "UPDATE users SET name = ?, target_exam = ?, initials = ? WHERE id = ?",
            (new_name, new_exam, initials, user_id),
        )
        updated = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        return _serialize_user(updated)


def change_user_password(
    user_id: str, current_password: str, new_password: str
) -> bool:
    with get_connection() as conn:
        row = conn.execute("SELECT * FROM users WHERE id = ?", (user_id,)).fetchone()
        if not row:
            return False
        if not verify_password(current_password, row["password_hash"]):
            raise ValueError("Current password is incorrect.")
        conn.execute(
            "UPDATE users SET password_hash = ? WHERE id = ?",
            (hash_password(new_password), user_id),
        )
        return True


# ----------------- Documents ----------------- #
def save_document(
    user_id: str,
    name: str,
    size: str,
    chunks: List[str],
    doc_id: Optional[str] = None,
    embeddings: Optional[List[List[float]]] = None,
) -> Dict[str, Any]:
    doc_id = doc_id or f"doc_{uuid.uuid4().hex[:8]}"
    uploaded_at = datetime.datetime.now().strftime("%I:%M %p")
    emb_json = json.dumps(embeddings) if embeddings else None
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO documents (id, user_id, name, size, chunks_count, chunks_json, embeddings_json, uploaded_at)
            VALUES (?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (doc_id, user_id, name, size, len(chunks), json.dumps(chunks), emb_json, uploaded_at),
        )
        _log_activity_conn(
            conn,
            user_id=user_id,
            act_type="document",
            title=f"Indexed Document: {name}",
            agent="PDF/RAG Agent",
        )
    return {
        "id": doc_id,
        "userId": user_id,
        "name": name,
        "size": size,
        "chunksCount": len(chunks),
        "chunks": chunks,
        "hasEmbeddings": bool(embeddings),
        "uploadedAt": uploaded_at,
    }


def list_documents(user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        if user_id:
            rows = conn.execute(
                "SELECT * FROM documents WHERE user_id = ? ORDER BY rowid DESC",
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute("SELECT * FROM documents ORDER BY rowid DESC").fetchall()

        return [
            {
                "id": r["id"],
                "userId": r["user_id"],
                "name": r["name"],
                "size": r["size"],
                "chunksCount": r["chunks_count"],
                "chunks": json.loads(r["chunks_json"]),
                "hasEmbeddings": bool(r["embeddings_json"]),
                "uploadedAt": r["uploaded_at"],
            }
            for r in rows
        ]


def get_document_entries(
    document_id: Optional[str], user_id: Optional[str] = None
) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        if document_id:
            rows = conn.execute(
                "SELECT chunks_json, embeddings_json FROM documents WHERE id = ?",
                (document_id,),
            ).fetchall()
        elif user_id:
            rows = conn.execute(
                "SELECT chunks_json, embeddings_json FROM documents WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT chunks_json, embeddings_json FROM documents"
            ).fetchall()

        entries: List[Dict[str, Any]] = []
        for r in rows:
            chunks = json.loads(r["chunks_json"])
            embeddings = json.loads(r["embeddings_json"]) if r["embeddings_json"] else None
            for idx, chunk in enumerate(chunks):
                emb = embeddings[idx] if embeddings and idx < len(embeddings) else None
                entries.append({"chunk": chunk, "embedding": emb})
        return entries


def get_document_chunks(document_id: Optional[str], user_id: Optional[str] = None) -> List[str]:
    return [e["chunk"] for e in get_document_entries(document_id, user_id=user_id)]


def delete_document(doc_id: str, user_id: Optional[str] = None) -> bool:
    with get_connection() as conn:
        if user_id:
            cur = conn.execute(
                "DELETE FROM documents WHERE id = ? AND user_id = ?", (doc_id, user_id)
            )
        else:
            cur = conn.execute("DELETE FROM documents WHERE id = ?", (doc_id,))
        return cur.rowcount > 0


# ----------------- Chat History ----------------- #
def save_chat_message(
    user_id: str,
    role: str,
    content: str,
    agent: Optional[str] = None,
    delegated_to: Optional[str] = None,
    delegation_reason: Optional[str] = None,
    coordinator_note: Optional[str] = None,
    document_id: Optional[str] = None,
    timestamp: Optional[str] = None,
) -> Dict[str, Any]:
    msg_id = f"msg_{uuid.uuid4().hex[:10]}"
    ts = timestamp or datetime.datetime.now().strftime("%I:%M %p")
    created_at = _now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO chat_messages (
                id, user_id, role, agent, delegated_to, delegation_reason,
                coordinator_note, content, document_id, timestamp, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                msg_id,
                user_id,
                role,
                agent,
                delegated_to,
                delegation_reason,
                coordinator_note,
                content,
                document_id,
                ts,
                created_at,
            ),
        )
        if role == "assistant":
            _touch_streak(conn, user_id)
    return {
        "id": msg_id,
        "userId": user_id,
        "role": role,
        "agent": agent,
        "delegatedTo": delegated_to,
        "delegationReason": delegation_reason,
        "coordinatorNote": coordinator_note,
        "content": content,
        "documentId": document_id,
        "timestamp": ts,
    }


def get_chat_history(user_id: str, limit: int = 100) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            """
            SELECT * FROM (
                SELECT rowid AS _rid, * FROM chat_messages
                WHERE user_id = ?
                ORDER BY rowid DESC
                LIMIT ?
            )
            ORDER BY _rid ASC
            """,
            (user_id, limit),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "role": r["role"],
                "agent": r["agent"] or "COORDINATOR",
                "delegatedTo": r["delegated_to"],
                "delegationReason": r["delegation_reason"],
                "coordinatorNote": r["coordinator_note"],
                "content": r["content"],
                "documentId": r["document_id"],
                "timestamp": r["timestamp"],
            }
            for r in rows
        ]


def clear_chat_history(user_id: str) -> int:
    with get_connection() as conn:
        cur = conn.execute("DELETE FROM chat_messages WHERE user_id = ?", (user_id,))
        return cur.rowcount


# ----------------- Quizzes ----------------- #
def save_quiz(
    user_id: str,
    topic: str,
    difficulty: str,
    questions: List[Dict[str, Any]],
    quiz_id: Optional[str] = None,
) -> Dict[str, Any]:
    quiz_id = quiz_id or f"quiz_{uuid.uuid4().hex[:8]}"
    created_at = _now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO quizzes (id, user_id, topic, difficulty, questions_json, created_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (quiz_id, user_id, topic, difficulty, json.dumps(questions), created_at),
        )
    return {
        "id": quiz_id,
        "userId": user_id,
        "topic": topic,
        "difficulty": difficulty,
        "questions": questions,
        "studentScore": None,
        "createdAt": created_at,
    }


def submit_quiz_score(
    quiz_id: str,
    user_id: str,
    score_pct: int,
    correct_count: int,
    total_count: int,
    topic: Optional[str] = None,
) -> Dict[str, Any]:
    submitted_at = _now_iso()
    with get_connection() as conn:
        row = conn.execute("SELECT topic FROM quizzes WHERE id = ?", (quiz_id,)).fetchone()
        resolved_topic = (row["topic"] if row else None) or topic or "Study Quiz"

        if row:
            conn.execute(
                """
                UPDATE quizzes
                SET student_score = ?, correct_count = ?, total_count = ?, submitted_at = ?
                WHERE id = ?
                """,
                (score_pct, correct_count, total_count, submitted_at, quiz_id),
            )
        else:
            conn.execute(
                """
                INSERT INTO quizzes (
                    id, user_id, topic, difficulty, questions_json,
                    student_score, correct_count, total_count, created_at, submitted_at
                )
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    quiz_id,
                    user_id,
                    resolved_topic,
                    "medium",
                    "[]",
                    score_pct,
                    correct_count,
                    total_count,
                    submitted_at,
                    submitted_at,
                ),
            )

        _log_activity_conn(
            conn,
            user_id=user_id,
            act_type="quiz",
            title=f"{resolved_topic} Quiz",
            score=f"{score_pct}%",
            agent="Quiz Agent",
            duration_minutes=max(5.0, total_count * 2.0),
        )
    return {
        "id": quiz_id,
        "topic": resolved_topic,
        "studentScore": score_pct,
        "correctCount": correct_count,
        "totalCount": total_count,
        "submittedAt": submitted_at,
    }


def list_quizzes(user_id: str) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        rows = conn.execute(
            "SELECT * FROM quizzes WHERE user_id = ? ORDER BY rowid DESC LIMIT 20",
            (user_id,),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "topic": r["topic"],
                "difficulty": r["difficulty"],
                "questions": json.loads(r["questions_json"]),
                "studentScore": r["student_score"],
                "createdAt": r["created_at"],
                "submittedAt": r["submitted_at"],
            }
            for r in rows
        ]


# ----------------- Study Plans ----------------- #
def save_study_plan(
    user_id: str,
    subject: str,
    exam_date: str,
    available_hours: float,
    phases: List[Dict[str, Any]],
    plan_id: Optional[str] = None,
) -> Dict[str, Any]:
    plan_id = plan_id or f"plan_{uuid.uuid4().hex[:8]}"
    now = _now_iso()
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO study_plans (
                id, user_id, subject, exam_date, available_hours, status, phases_json, created_at, updated_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                plan_id,
                user_id,
                subject,
                exam_date,
                available_hours,
                "ACTIVE",
                json.dumps(phases),
                now,
                now,
            ),
        )
        _log_activity_conn(
            conn,
            user_id=user_id,
            act_type="plan",
            title=f"Generated Study Plan: {subject}",
            agent="Planner Agent",
        )
    return {
        "id": plan_id,
        "userId": user_id,
        "subject": subject,
        "examDate": exam_date,
        "availableHours": available_hours,
        "status": "ACTIVE",
        "phases": phases,
        "createdAt": now,
    }


def get_latest_study_plan(user_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM study_plans WHERE user_id = ? ORDER BY rowid DESC LIMIT 1",
            (user_id,),
        ).fetchone()
        if not row:
            return None
        return {
            "id": row["id"],
            "userId": row["user_id"],
            "subject": row["subject"],
            "examDate": row["exam_date"],
            "availableHours": row["available_hours"],
            "status": row["status"],
            "phases": json.loads(row["phases_json"]),
            "createdAt": row["created_at"],
        }


def update_study_plan_task(
    plan_id: str, user_id: str, task_id: str, completed: bool
) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
        ).fetchone()
        if not row:
            return None
        phases = json.loads(row["phases_json"])
        for phase in phases:
            for task in phase.get("tasks", []):
                if task.get("id") == task_id:
                    task["completed"] = completed
        now = _now_iso()
        conn.execute(
            "UPDATE study_plans SET phases_json = ?, updated_at = ? WHERE id = ?",
            (json.dumps(phases), now, plan_id),
        )
        if completed:
            _log_activity_conn(
                conn,
                user_id=user_id,
                act_type="plan",
                title=f"Completed Task in {row['subject']}",
                agent="Planner Agent",
                duration_minutes=30,
            )
        return {
            "id": row["id"],
            "userId": row["user_id"],
            "subject": row["subject"],
            "examDate": row["exam_date"],
            "availableHours": row["available_hours"],
            "status": row["status"],
            "phases": phases,
            "createdAt": row["created_at"],
        }


# ----------------- Activities & Progress ----------------- #
def _log_activity_conn(
    conn: sqlite3.Connection,
    user_id: str,
    act_type: str,
    title: str,
    score: Optional[str] = None,
    agent: Optional[str] = None,
    duration_minutes: float = 0.0,
) -> int:
    _touch_streak(conn, user_id)
    if duration_minutes > 0:
        conn.execute(
            """
            UPDATE user_stats
            SET study_hours_completed = ROUND(study_hours_completed + ?, 2)
            WHERE user_id = ?
            """,
            (duration_minutes / 60.0, user_id),
        )
    cur = conn.execute(
        """
        INSERT INTO activities (user_id, type, title, score, agent, duration_minutes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        """,
        (user_id, act_type, title, score, agent, duration_minutes, _now_iso()),
    )
    return cur.lastrowid


def log_activity(
    user_id: str,
    act_type: str,
    title: str,
    score: Optional[str] = None,
    agent: Optional[str] = None,
    duration_minutes: float = 0.0,
) -> Dict[str, Any]:
    with get_connection() as conn:
        act_id = _log_activity_conn(
            conn, user_id, act_type, title, score, agent, duration_minutes
        )
        return {
            "id": act_id,
            "type": act_type,
            "title": title,
            "score": score,
            "agent": agent,
            "time": "Just now",
        }


def _format_relative_time(iso_str: str) -> str:
    try:
        dt = datetime.datetime.fromisoformat(iso_str)
        diff = datetime.datetime.now() - dt
        secs = int(diff.total_seconds())
        if secs < 60:
            return "Just now"
        if secs < 3600:
            mins = secs // 60
            return f"{mins} min{'s' if mins != 1 else ''} ago"
        if secs < 86400:
            hrs = secs // 3600
            return f"{hrs} hour{'s' if hrs != 1 else ''} ago"
        days = secs // 86400
        if days == 1:
            return "Yesterday"
        return f"{days} days ago"
    except Exception:
        return iso_str


def get_progress(user_id: str) -> Dict[str, Any]:
    with get_connection() as conn:
        _ensure_user_stats(conn, user_id)
        stats = conn.execute(
            "SELECT * FROM user_stats WHERE user_id = ?", (user_id,)
        ).fetchone()

        quiz_rows = conn.execute(
            "SELECT topic, student_score FROM quizzes WHERE user_id = ? AND student_score IS NOT NULL",
            (user_id,),
        ).fetchall()

        act_rows = conn.execute(
            "SELECT * FROM activities WHERE user_id = ? ORDER BY id DESC LIMIT 8",
            (user_id,),
        ).fetchall()

        is_demo_baseline = user_id == "usr_guest_demo" and len(quiz_rows) == 0
        total_quizzes = 14 if is_demo_baseline else len(quiz_rows)
        if quiz_rows:
            avg_score = round(sum(r["student_score"] for r in quiz_rows) / len(quiz_rows))
        elif is_demo_baseline:
            avg_score = 84
        else:
            avg_score = 0

        # Build subject mastery from baseline + submitted quizzes
        subject_mastery = [
            {
                "subject": "Data Structures & Algorithms",
                "mastery": 88 if is_demo_baseline else 50,
                "weakTopics": ["Red-Black Trees", "Dynamic Programming"],
            },
            {
                "subject": "Operating Systems",
                "mastery": 74 if is_demo_baseline else 50,
                "weakTopics": ["Page Replacement", "Deadlock Detection"],
            },
            {
                "subject": "Computer Networks",
                "mastery": 92 if is_demo_baseline else 50,
                "weakTopics": ["Subnet Masking"],
            },
            {
                "subject": "Database Management Systems",
                "mastery": 81 if is_demo_baseline else 50,
                "weakTopics": ["B+ Trees", "Isolation Levels"],
            },
        ]

        # Incorporate real submitted quiz topics into subjectMastery
        topic_scores: Dict[str, List[int]] = {}
        for qr in quiz_rows:
            topic_scores.setdefault(qr["topic"], []).append(qr["student_score"])
        for topic, scores in topic_scores.items():
            topic_avg = round(sum(scores) / len(scores))
            matched = False
            for subj in subject_mastery:
                if subj["subject"].lower() in topic.lower() or topic.lower() in subj["subject"].lower():
                    subj["mastery"] = topic_avg
                    matched = True
                    break
            if not matched:
                subject_mastery.insert(
                    0,
                    {
                        "subject": topic,
                        "mastery": topic_avg,
                        "weakTopics": [f"{topic} Practice"] if topic_avg < 80 else [],
                    },
                )

        recent_activities = [
            {
                "id": r["id"],
                "type": r["type"],
                "title": r["title"],
                "score": r["score"],
                "agent": r["agent"],
                "time": _format_relative_time(r["created_at"]),
            }
            for r in act_rows
        ]
        if not recent_activities and is_demo_baseline:
            recent_activities = [
                {
                    "id": 1,
                    "type": "quiz",
                    "title": "OS Deadlocks & Scheduling Quiz",
                    "score": "80%",
                    "time": "2 hours ago",
                },
                {
                    "id": 2,
                    "type": "chat",
                    "title": "Tutor Session: Dijkstra Algorithm",
                    "agent": "Tutor Agent",
                    "time": "Yesterday",
                },
                {
                    "id": 3,
                    "type": "document",
                    "title": "RAG Summary: Lecture 8 Notes",
                    "agent": "PDF/RAG Agent",
                    "time": "2 days ago",
                },
            ]

        return {
            "streakDays": stats["streak_days"],
            "totalQuizzesTaken": total_quizzes,
            "averageScore": avg_score,
            "studyHoursCompleted": round(stats["study_hours_completed"], 1),
            "subjectMastery": subject_mastery,
            "recentActivities": recent_activities,
        }
