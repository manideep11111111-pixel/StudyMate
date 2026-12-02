import os
import json
import uuid
import hmac
import hashlib
import sqlite3
import datetime
import threading
from contextlib import contextmanager
from typing import Any, Dict, Iterator, List, Optional, Tuple

BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
DEFAULT_DB_PATH = os.path.join(BASE_DIR, "data", "studymate.db")
DB_PATH = os.getenv("STUDYMATE_DB_PATH", DEFAULT_DB_PATH)

_pg_pool = None
_pg_pool_dsn: Optional[str] = None
_pg_pool_lock = threading.Lock()
_initialized_target: Optional[str] = None
_init_lock = threading.Lock()
_migrated_users: set[str] = set()


def _get_sqlite_path() -> str:
    return os.getenv("STUDYMATE_DB_PATH", "").strip() or DEFAULT_DB_PATH


def _get_pooled_url() -> str:
    return (
        os.getenv("DATABASE_URL", "").strip()
        or os.getenv("DATABASE_URL_UNPOOLED", "").strip()
    )


def _get_direct_url() -> str:
    return (
        os.getenv("DATABASE_URL_UNPOOLED", "").strip()
        or os.getenv("DATABASE_URL", "").strip()
    )


def _is_postgres() -> bool:
    if os.getenv("STUDYMATE_DB_PATH", "").strip():
        return False
    return bool(_get_pooled_url())


def get_db_backend_label() -> str:
    return "PostgreSQL (Neon)" if _is_postgres() else "SQLite"


def _order_column(conn: "_DBConn") -> str:
    return "seq" if conn.is_pg else "rowid"


def _require_psycopg():
    try:
        import psycopg
        from psycopg.rows import dict_row
        from psycopg_pool import ConnectionPool
    except ImportError as exc:
        raise RuntimeError(
            "PostgreSQL driver 'psycopg[binary,pool]' is required when DATABASE_URL is set. "
            "Install it with: pip install 'psycopg[binary,pool]>=3.2.0'"
        ) from exc
    return psycopg, dict_row, ConnectionPool


def _get_pool():
    global _pg_pool, _pg_pool_dsn
    dsn = _get_pooled_url()
    if not dsn:
        raise RuntimeError("DATABASE_URL is not configured.")
    with _pg_pool_lock:
        if _pg_pool is not None and _pg_pool_dsn == dsn:
            return _pg_pool
        if _pg_pool is not None:
            _pg_pool.close()
            _pg_pool = None
        _, dict_row, ConnectionPool = _require_psycopg()
        _pg_pool = ConnectionPool(
            conninfo=dsn,
            min_size=1,
            max_size=10,
            open=True,
            check=ConnectionPool.check_connection,
            kwargs={"row_factory": dict_row, "prepare_threshold": None, "connect_timeout": 10},
        )
        _pg_pool_dsn = dsn
        return _pg_pool


def close_pool() -> None:
    """Close the Postgres connection pool cleanly on application shutdown."""
    global _pg_pool, _pg_pool_dsn
    with _pg_pool_lock:
        if _pg_pool is not None:
            _pg_pool.close()
            _pg_pool = None
            _pg_pool_dsn = None


class _DBConn:
    """Thin adapter normalizing placeholders and row handling across Postgres and SQLite."""

    def __init__(self, raw_conn: Any, is_pg: bool):
        self._conn = raw_conn
        self.is_pg = is_pg

    def execute(self, sql: str, params: Tuple[Any, ...] = ()) -> Any:
        if self.is_pg:
            sql = sql.replace("?", "%s")
        return self._conn.execute(sql, params)


@contextmanager
def get_connection() -> Iterator[_DBConn]:
    if _is_postgres():
        pool = _get_pool()
        with pool.connection() as conn:
            with conn.transaction():
                yield _DBConn(conn, is_pg=True)
        return

    db_path = _get_sqlite_path()
    os.makedirs(os.path.dirname(db_path), exist_ok=True)
    conn = sqlite3.connect(db_path, check_same_thread=False)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL;")
    conn.execute("PRAGMA foreign_keys=ON;")
    try:
        with conn:
            yield _DBConn(conn, is_pg=False)
    finally:
        conn.close()


@contextmanager
def _get_migration_connection() -> Iterator[_DBConn]:
    """Use direct (unpooled) connection for Postgres DDL/migrations per Neon best practices."""
    if _is_postgres():
        psycopg, dict_row, _ = _require_psycopg()
        direct_dsn = _get_direct_url()
        with psycopg.connect(
            direct_dsn, row_factory=dict_row, prepare_threshold=None, connect_timeout=10
        ) as conn:
            with conn.transaction():
                yield _DBConn(conn, is_pg=True)
        return

    with get_connection() as conn:
        yield conn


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


def init_db(force: bool = False) -> None:
    global _initialized_target
    target_key = f"pg:{_get_direct_url()}" if _is_postgres() else f"sqlite:{_get_sqlite_path()}"
    with _init_lock:
        if not force and _initialized_target == target_key:
            return
        _init_db_impl()
        _initialized_target = target_key


def _init_db_impl() -> None:
    with _get_migration_connection() as conn:
        float_type = "DOUBLE PRECISION" if conn.is_pg else "REAL"
        seq_col = "seq BIGSERIAL, " if conn.is_pg else ""
        activity_id_col = (
            "id BIGINT GENERATED BY DEFAULT AS IDENTITY PRIMARY KEY"
            if conn.is_pg
            else "id INTEGER PRIMARY KEY AUTOINCREMENT"
        )

        statements = [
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
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS documents (
                id TEXT PRIMARY KEY,
                {seq_col}user_id TEXT NOT NULL,
                name TEXT NOT NULL,
                size TEXT NOT NULL,
                chunks_count INTEGER NOT NULL,
                chunks_json TEXT NOT NULL,
                embeddings_json TEXT,
                uploaded_at TEXT NOT NULL
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS chat_sessions (
                id TEXT PRIMARY KEY,
                {seq_col}user_id TEXT NOT NULL,
                title TEXT NOT NULL DEFAULT 'New chat',
                document_id TEXT,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS chat_messages (
                id TEXT PRIMARY KEY,
                {seq_col}user_id TEXT NOT NULL,
                session_id TEXT,
                role TEXT NOT NULL,
                agent TEXT,
                delegated_to TEXT,
                delegation_reason TEXT,
                coordinator_note TEXT,
                content TEXT NOT NULL,
                document_id TEXT,
                steps_json TEXT,
                artifacts_json TEXT,
                timestamp TEXT NOT NULL,
                created_at TEXT NOT NULL
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS quizzes (
                id TEXT PRIMARY KEY,
                {seq_col}user_id TEXT NOT NULL,
                topic TEXT NOT NULL,
                difficulty TEXT NOT NULL,
                questions_json TEXT NOT NULL,
                student_score INTEGER,
                correct_count INTEGER,
                total_count INTEGER,
                created_at TEXT NOT NULL,
                submitted_at TEXT
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS study_plans (
                id TEXT PRIMARY KEY,
                {seq_col}user_id TEXT NOT NULL,
                subject TEXT NOT NULL,
                exam_date TEXT NOT NULL,
                available_hours {float_type} NOT NULL,
                status TEXT NOT NULL DEFAULT 'ACTIVE',
                phases_json TEXT NOT NULL,
                created_at TEXT NOT NULL,
                updated_at TEXT NOT NULL
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS activities (
                {activity_id_col},
                user_id TEXT NOT NULL,
                type TEXT NOT NULL,
                title TEXT NOT NULL,
                score TEXT,
                agent TEXT,
                duration_minutes {float_type} DEFAULT 0,
                created_at TEXT NOT NULL
            )
            """,
            f"""
            CREATE TABLE IF NOT EXISTS user_stats (
                user_id TEXT PRIMARY KEY,
                streak_days INTEGER NOT NULL DEFAULT 1,
                study_hours_completed {float_type} NOT NULL DEFAULT 0,
                last_active_date TEXT NOT NULL
            )
            """,
            "CREATE INDEX IF NOT EXISTS idx_docs_user ON documents(user_id)",
            "CREATE INDEX IF NOT EXISTS idx_chat_sessions_user ON chat_sessions(user_id, updated_at)",
            "CREATE INDEX IF NOT EXISTS idx_chat_user ON chat_messages(user_id, created_at)",
            "CREATE INDEX IF NOT EXISTS idx_quizzes_user ON quizzes(user_id, created_at)",
            "CREATE INDEX IF NOT EXISTS idx_plans_user ON study_plans(user_id, created_at)",
            "CREATE INDEX IF NOT EXISTS idx_activities_user ON activities(user_id, created_at)",
        ]

        for stmt in statements:
            conn.execute(stmt)

        if conn.is_pg:
            conn.execute("ALTER TABLE documents ADD COLUMN IF NOT EXISTS embeddings_json TEXT")
            conn.execute("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS session_id TEXT")
            conn.execute("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS steps_json TEXT")
            conn.execute("ALTER TABLE chat_messages ADD COLUMN IF NOT EXISTS artifacts_json TEXT")
            for tbl in ("documents", "chat_sessions", "chat_messages", "quizzes", "study_plans"):
                conn.execute(f"ALTER TABLE {tbl} ADD COLUMN IF NOT EXISTS seq BIGSERIAL")
        else:
            # Migrate existing SQLite documents table if embeddings_json column is missing
            cols = [
                r["name"]
                for r in conn.execute("PRAGMA table_info(documents)").fetchall()
            ]
            if "embeddings_json" not in cols:
                conn.execute("ALTER TABLE documents ADD COLUMN embeddings_json TEXT")
            chat_cols = [
                r["name"]
                for r in conn.execute("PRAGMA table_info(chat_messages)").fetchall()
            ]
            if "session_id" not in chat_cols:
                conn.execute("ALTER TABLE chat_messages ADD COLUMN session_id TEXT")
            if "steps_json" not in chat_cols:
                conn.execute("ALTER TABLE chat_messages ADD COLUMN steps_json TEXT")
            if "artifacts_json" not in chat_cols:
                conn.execute("ALTER TABLE chat_messages ADD COLUMN artifacts_json TEXT")

        conn.execute(
            "CREATE INDEX IF NOT EXISTS idx_chat_session ON chat_messages(session_id, created_at)"
        )

        # Seed default demo student account if absent
        demo = conn.execute(
            "SELECT id FROM users WHERE email = ?", ("alex.chen@university.edu",)
        ).fetchone()
        if not demo:
            conn.execute(
                """
                INSERT INTO users (id, name, email, password_hash, target_exam, role, initials, avatar_bg, created_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT (id) DO NOTHING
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
            _ensure_user_stats(conn, "usr_guest_demo", default_streak=1, default_hours=0.0)


def _ensure_user_stats(
    conn: _DBConn,
    user_id: str,
    default_streak: int = 1,
    default_hours: float = 0.0,
) -> None:
    conn.execute(
        """
        INSERT INTO user_stats (user_id, streak_days, study_hours_completed, last_active_date)
        VALUES (?, ?, ?, ?)
        ON CONFLICT (user_id) DO NOTHING
        """,
        (user_id, default_streak, default_hours, _today_str()),
    )


def _touch_streak(conn: _DBConn, user_id: str) -> None:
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


def _serialize_user(row: Any) -> Dict[str, Any]:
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


def count_documents(user_id: Optional[str] = None) -> int:
    with get_connection() as conn:
        if user_id:
            row = conn.execute(
                "SELECT COUNT(*) AS c FROM documents WHERE user_id = ?", (user_id,)
            ).fetchone()
        else:
            row = conn.execute("SELECT COUNT(*) AS c FROM documents").fetchone()
        return int(row["c"]) if row else 0


def list_documents(user_id: Optional[str] = None) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        order_col = _order_column(conn)
        if user_id:
            rows = conn.execute(
                f"SELECT * FROM documents WHERE user_id = ? ORDER BY {order_col} DESC",
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                f"SELECT * FROM documents ORDER BY {order_col} DESC"
            ).fetchall()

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
                "SELECT id, name, chunks_json, embeddings_json FROM documents WHERE id = ?",
                (document_id,),
            ).fetchall()
        elif user_id:
            rows = conn.execute(
                "SELECT id, name, chunks_json, embeddings_json FROM documents WHERE user_id = ?",
                (user_id,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT id, name, chunks_json, embeddings_json FROM documents"
            ).fetchall()

        entries: List[Dict[str, Any]] = []
        for r in rows:
            chunks = json.loads(r["chunks_json"])
            embeddings = json.loads(r["embeddings_json"]) if r["embeddings_json"] else None
            for idx, chunk in enumerate(chunks):
                emb = embeddings[idx] if embeddings and idx < len(embeddings) else None
                entries.append(
                    {
                        "documentId": r["id"],
                        "documentName": r["name"],
                        "chunkIndex": idx + 1,
                        "chunk": chunk,
                        "embedding": emb,
                    }
                )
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


# ----------------- Chat Sessions & History ----------------- #
def _derive_session_title(text: str) -> str:
    cleaned = " ".join((text or "").strip().split())
    if not cleaned:
        return "New chat"
    if len(cleaned) <= 48:
        return cleaned
    return cleaned[:45].rstrip() + "..."


def _migrate_legacy_messages(conn: _DBConn, user_id: str) -> None:
    """Attach any pre-session chat_messages rows for user_id to a legacy session."""
    if not conn.is_pg:
        # In tests/SQLite, local file queries are instant and DB path may swap
        pass
    elif user_id in _migrated_users:
        return

    order_col = _order_column(conn)
    orphan = conn.execute(
        f"""
        SELECT id, content, document_id, created_at FROM chat_messages
        WHERE user_id = ? AND (session_id IS NULL OR session_id = '')
        ORDER BY {order_col} ASC
        LIMIT 1
        """,
        (user_id,),
    ).fetchone()
    if not orphan:
        if conn.is_pg:
            _migrated_users.add(user_id)
        return

    legacy_id = f"chat_{uuid.uuid4().hex[:10]}"
    now = _now_iso()
    title = _derive_session_title(orphan["content"])
    conn.execute(
        """
        INSERT INTO chat_sessions (id, user_id, title, document_id, created_at, updated_at)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (legacy_id, user_id, title, orphan["document_id"], orphan["created_at"] or now, now),
    )
    conn.execute(
        """
        UPDATE chat_messages
        SET session_id = ?
        WHERE user_id = ? AND (session_id IS NULL OR session_id = '')
        """,
        (legacy_id, user_id),
    )
    if conn.is_pg:
        _migrated_users.add(user_id)


def create_chat_session(
    user_id: str,
    title: str = "New chat",
    document_id: Optional[str] = None,
) -> Dict[str, Any]:
    session_id = f"chat_{uuid.uuid4().hex[:10]}"
    now = _now_iso()
    clean_title = _derive_session_title(title) if title and title.strip() else "New chat"
    with get_connection() as conn:
        conn.execute(
            """
            INSERT INTO chat_sessions (id, user_id, title, document_id, created_at, updated_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (session_id, user_id, clean_title, document_id, now, now),
        )
    return {
        "id": session_id,
        "userId": user_id,
        "title": clean_title,
        "documentId": document_id,
        "messageCount": 0,
        "createdAt": now,
        "updatedAt": now,
    }


def get_chat_session(user_id: str, session_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        _migrate_legacy_messages(conn, user_id)
        row = conn.execute(
            "SELECT * FROM chat_sessions WHERE id = ? AND user_id = ?",
            (session_id, user_id),
        ).fetchone()
        if not row:
            return None
        cnt_row = conn.execute(
            "SELECT COUNT(*) AS c FROM chat_messages WHERE session_id = ? AND user_id = ?",
            (session_id, user_id),
        ).fetchone()
        return {
            "id": row["id"],
            "userId": row["user_id"],
            "title": row["title"],
            "documentId": row["document_id"],
            "messageCount": int(cnt_row["c"]) if cnt_row else 0,
            "createdAt": row["created_at"],
            "updatedAt": row["updated_at"],
        }


def list_chat_sessions(user_id: str, limit: int = 50) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        _migrate_legacy_messages(conn, user_id)
        order_col = _order_column(conn)
        rows = conn.execute(
            f"""
            SELECT s.id, s.user_id, s.title, s.document_id, s.created_at, s.updated_at,
                   COUNT(m.id) AS message_count
            FROM chat_sessions s
            LEFT JOIN chat_messages m
              ON m.session_id = s.id AND m.user_id = s.user_id
            WHERE s.user_id = ?
            GROUP BY s.id, s.user_id, s.title, s.document_id, s.created_at, s.updated_at, s.{order_col}
            ORDER BY s.updated_at DESC, s.{order_col} DESC
            LIMIT ?
            """,
            (user_id, limit),
        ).fetchall()
        return [
            {
                "id": r["id"],
                "userId": r["user_id"],
                "title": r["title"],
                "documentId": r["document_id"],
                "messageCount": int(r["message_count"] or 0),
                "createdAt": r["created_at"],
                "updatedAt": r["updated_at"],
            }
            for r in rows
        ]


def delete_chat_session(user_id: str, session_id: str) -> bool:
    with get_connection() as conn:
        conn.execute(
            "DELETE FROM chat_messages WHERE session_id = ? AND user_id = ?",
            (session_id, user_id),
        )
        cur = conn.execute(
            "DELETE FROM chat_sessions WHERE id = ? AND user_id = ?",
            (session_id, user_id),
        )
        return cur.rowcount > 0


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
    session_id: Optional[str] = None,
    steps: Optional[List[Dict[str, Any]]] = None,
    artifacts: Optional[List[Dict[str, Any]]] = None,
) -> Dict[str, Any]:
    msg_id = f"msg_{uuid.uuid4().hex[:10]}"
    ts = timestamp or datetime.datetime.now().strftime("%I:%M %p")
    created_at = _now_iso()
    steps_json = json.dumps(steps) if steps else None
    artifacts_json = json.dumps(artifacts) if artifacts else None
    with get_connection() as conn:
        if session_id:
            existing = conn.execute(
                "SELECT id, title, document_id FROM chat_sessions WHERE id = ? AND user_id = ?",
                (session_id, user_id),
            ).fetchone()
            if not existing:
                initial_title = _derive_session_title(content) if role == "user" else "New chat"
                conn.execute(
                    """
                    INSERT INTO chat_sessions (id, user_id, title, document_id, created_at, updated_at)
                    VALUES (?, ?, ?, ?, ?, ?)
                    """,
                    (session_id, user_id, initial_title, document_id, created_at, created_at),
                )
            else:
                new_title = (
                    _derive_session_title(content)
                    if role == "user" and existing["title"] == "New chat"
                    else existing["title"]
                )
                new_doc_id = document_id if document_id is not None else existing["document_id"]
                conn.execute(
                    """
                    UPDATE chat_sessions
                    SET title = ?, document_id = ?, updated_at = ?
                    WHERE id = ? AND user_id = ?
                    """,
                    (new_title, new_doc_id, created_at, session_id, user_id),
                )

        conn.execute(
            """
            INSERT INTO chat_messages (
                id, user_id, session_id, role, agent, delegated_to, delegation_reason,
                coordinator_note, content, document_id, steps_json, artifacts_json, timestamp, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                msg_id,
                user_id,
                session_id,
                role,
                agent,
                delegated_to,
                delegation_reason,
                coordinator_note,
                content,
                document_id,
                steps_json,
                artifacts_json,
                ts,
                created_at,
            ),
        )
        if role == "assistant":
            _touch_streak(conn, user_id)
    return {
        "id": msg_id,
        "userId": user_id,
        "sessionId": session_id,
        "role": role,
        "agent": agent,
        "delegatedTo": delegated_to,
        "delegationReason": delegation_reason,
        "coordinatorNote": coordinator_note,
        "content": content,
        "documentId": document_id,
        "steps": steps or [],
        "artifacts": artifacts or [],
        "timestamp": ts,
    }


def save_chat_turn(
    *,
    user_id: str,
    user_content: str,
    assistant_content: str,
    delegated_to: str,
    delegation_reason: str,
    coordinator_note: str,
    document_id: Optional[str] = None,
    session_id: Optional[str] = None,
    timestamp: Optional[str] = None,
    steps: Optional[List[Dict[str, Any]]] = None,
    artifacts: Optional[List[Dict[str, Any]]] = None,
    activity_title: Optional[str] = None,
    activity_agent: Optional[str] = None,
) -> Tuple[Dict[str, Any], Dict[str, Any]]:
    """Persist session, user message, assistant message, and activity in one DB transaction."""
    ts = timestamp or datetime.datetime.now().strftime("%I:%M %p")
    now = _now_iso()
    resolved_session_id = (session_id or "").strip() or f"chat_{uuid.uuid4().hex[:10]}"
    user_msg_id = f"msg_{uuid.uuid4().hex[:10]}"
    asst_msg_id = f"msg_{uuid.uuid4().hex[:10]}"
    steps_json = json.dumps(steps) if steps else None
    artifacts_json = json.dumps(artifacts) if artifacts else None

    with get_connection() as conn:
        existing = conn.execute(
            "SELECT id, title, document_id, created_at FROM chat_sessions WHERE id = ? AND user_id = ?",
            (resolved_session_id, user_id),
        ).fetchone()

        if not existing:
            session_title = _derive_session_title(user_content)
            session_created_at = now
            session_doc_id = document_id
            conn.execute(
                """
                INSERT INTO chat_sessions (id, user_id, title, document_id, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?)
                """,
                (resolved_session_id, user_id, session_title, session_doc_id, now, now),
            )
        else:
            session_title = (
                _derive_session_title(user_content)
                if existing["title"] == "New chat"
                else existing["title"]
            )
            session_created_at = existing["created_at"]
            session_doc_id = document_id if document_id is not None else existing["document_id"]
            conn.execute(
                """
                UPDATE chat_sessions
                SET title = ?, document_id = ?, updated_at = ?
                WHERE id = ? AND user_id = ?
                """,
                (session_title, session_doc_id, now, resolved_session_id, user_id),
            )

        conn.execute(
            """
            INSERT INTO chat_messages (
                id, user_id, session_id, role, agent, delegated_to, delegation_reason,
                coordinator_note, content, document_id, steps_json, artifacts_json, timestamp, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                user_msg_id,
                user_id,
                resolved_session_id,
                "user",
                None,
                None,
                None,
                None,
                user_content,
                document_id,
                None,
                None,
                ts,
                now,
            ),
        )
        conn.execute(
            """
            INSERT INTO chat_messages (
                id, user_id, session_id, role, agent, delegated_to, delegation_reason,
                coordinator_note, content, document_id, steps_json, artifacts_json, timestamp, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                asst_msg_id,
                user_id,
                resolved_session_id,
                "assistant",
                "COORDINATOR",
                delegated_to,
                delegation_reason,
                coordinator_note,
                assistant_content,
                document_id,
                steps_json,
                artifacts_json,
                ts,
                now,
            ),
        )

        _log_activity_conn(
            conn,
            user_id=user_id,
            act_type="chat",
            title=activity_title or f"{delegated_to.title()} Session: {user_content[:42]}",
            agent=activity_agent or f"{delegated_to.title()} Agent",
            duration_minutes=5.0,
        )

        cnt_row = conn.execute(
            "SELECT COUNT(*) AS c FROM chat_messages WHERE session_id = ? AND user_id = ?",
            (resolved_session_id, user_id),
        ).fetchone()
        msg_count = int(cnt_row["c"]) if cnt_row else 2

    session_obj = {
        "id": resolved_session_id,
        "userId": user_id,
        "title": session_title,
        "documentId": session_doc_id,
        "messageCount": msg_count,
        "createdAt": session_created_at,
        "updatedAt": now,
    }
    assistant_msg = {
        "id": asst_msg_id,
        "userId": user_id,
        "sessionId": resolved_session_id,
        "role": "assistant",
        "agent": "COORDINATOR",
        "delegatedTo": delegated_to,
        "delegationReason": delegation_reason,
        "coordinatorNote": coordinator_note,
        "content": assistant_content,
        "documentId": document_id,
        "steps": steps or [],
        "artifacts": artifacts or [],
        "timestamp": ts,
    }
    return session_obj, assistant_msg


def get_chat_history(
    user_id: str,
    limit: int = 100,
    session_id: Optional[str] = None,
) -> List[Dict[str, Any]]:
    with get_connection() as conn:
        _migrate_legacy_messages(conn, user_id)
        order_col = _order_column(conn)
        target_session_id = session_id
        if target_session_id is None:
            latest = conn.execute(
                f"""
                SELECT id FROM chat_sessions
                WHERE user_id = ?
                ORDER BY updated_at DESC, {order_col} DESC
                LIMIT 1
                """,
                (user_id,),
            ).fetchone()
            target_session_id = latest["id"] if latest else None

        if target_session_id:
            rows = conn.execute(
                f"""
                SELECT * FROM (
                    SELECT {order_col} AS _rid, * FROM chat_messages
                    WHERE user_id = ? AND session_id = ?
                    ORDER BY {order_col} DESC
                    LIMIT ?
                ) AS sub
                ORDER BY _rid ASC
                """,
                (user_id, target_session_id, limit),
            ).fetchall()
        else:
            rows = conn.execute(
                f"""
                SELECT * FROM (
                    SELECT {order_col} AS _rid, * FROM chat_messages
                    WHERE user_id = ?
                    ORDER BY {order_col} DESC
                    LIMIT ?
                ) AS sub
                ORDER BY _rid ASC
                """,
                (user_id, limit),
            ).fetchall()

        return [
            {
                "id": r["id"],
                "sessionId": r["session_id"],
                "role": r["role"],
                "agent": r["agent"] or "COORDINATOR",
                "delegatedTo": r["delegated_to"],
                "delegationReason": r["delegation_reason"],
                "coordinatorNote": r["coordinator_note"],
                "content": r["content"],
                "documentId": r["document_id"],
                "steps": json.loads(r["steps_json"]) if r["steps_json"] else [],
                "artifacts": json.loads(r["artifacts_json"]) if r["artifacts_json"] else [],
                "timestamp": r["timestamp"],
            }
            for r in rows
        ]


def clear_chat_history(user_id: str, session_id: Optional[str] = None) -> int:
    with get_connection() as conn:
        if session_id:
            cur = conn.execute(
                "DELETE FROM chat_messages WHERE user_id = ? AND session_id = ?",
                (user_id, session_id),
            )
            return cur.rowcount
        cur = conn.execute("DELETE FROM chat_messages WHERE user_id = ?", (user_id,))
        conn.execute("DELETE FROM chat_sessions WHERE user_id = ?", (user_id,))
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
        order_col = _order_column(conn)
        rows = conn.execute(
            f"SELECT * FROM quizzes WHERE user_id = ? ORDER BY {order_col} DESC LIMIT 20",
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


def get_quiz_by_id(quiz_id: str, user_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        r = conn.execute(
            "SELECT * FROM quizzes WHERE id = ? AND user_id = ?",
            (quiz_id, user_id),
        ).fetchone()
        if not r:
            return None
        return {
            "id": r["id"],
            "userId": r["user_id"],
            "topic": r["topic"],
            "difficulty": r["difficulty"],
            "questions": json.loads(r["questions_json"]),
            "studentScore": r["student_score"],
            "createdAt": r["created_at"],
            "submittedAt": r["submitted_at"],
        }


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
        order_col = _order_column(conn)
        row = conn.execute(
            f"SELECT * FROM study_plans WHERE user_id = ? ORDER BY {order_col} DESC LIMIT 1",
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


def get_study_plan_by_id(plan_id: str, user_id: str) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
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


def update_study_plan_phases(
    plan_id: str,
    user_id: str,
    phases: List[Dict[str, Any]],
    exam_date: Optional[str] = None,
    available_hours: Optional[float] = None,
) -> Optional[Dict[str, Any]]:
    with get_connection() as conn:
        row = conn.execute(
            "SELECT * FROM study_plans WHERE id = ? AND user_id = ?",
            (plan_id, user_id),
        ).fetchone()
        if not row:
            return None
        new_exam = exam_date.strip() if exam_date and exam_date.strip() else row["exam_date"]
        new_hours = float(available_hours) if available_hours is not None else float(row["available_hours"])
        now = _now_iso()
        conn.execute(
            """
            UPDATE study_plans
            SET phases_json = ?, exam_date = ?, available_hours = ?, updated_at = ?
            WHERE id = ? AND user_id = ?
            """,
            (json.dumps(phases), new_exam, new_hours, now, plan_id, user_id),
        )
        _log_activity_conn(
            conn,
            user_id=user_id,
            act_type="plan",
            title=f"Rescheduled Study Plan: {row['subject']}",
            agent="Planner Agent",
        )
        return {
            "id": row["id"],
            "userId": row["user_id"],
            "subject": row["subject"],
            "examDate": new_exam,
            "availableHours": new_hours,
            "status": row["status"],
            "phases": phases,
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
    conn: _DBConn,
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
            SET study_hours_completed = study_hours_completed + ?
            WHERE user_id = ?
            """,
            (round(duration_minutes / 60.0, 4), user_id),
        )
    row = conn.execute(
        """
        INSERT INTO activities (user_id, type, title, score, agent, duration_minutes, created_at)
        VALUES (?, ?, ?, ?, ?, ?, ?)
        RETURNING id
        """,
        (user_id, act_type, title, score, agent, duration_minutes, _now_iso()),
    ).fetchone()
    return int(row["id"])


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

        plan_rows = conn.execute(
            f"SELECT subject FROM study_plans WHERE user_id = ? GROUP BY subject ORDER BY MAX({_order_column(conn)}) DESC LIMIT 6",
            (user_id,),
        ).fetchall()

        total_quizzes = len(quiz_rows)
        avg_score = (
            round(sum(r["student_score"] for r in quiz_rows) / total_quizzes)
            if total_quizzes
            else 0
        )

        # Build subject mastery from real submitted quizzes and active study plans
        topic_scores: Dict[str, List[int]] = {}
        for qr in quiz_rows:
            topic_scores.setdefault(qr["topic"], []).append(qr["student_score"])

        subject_mastery: List[Dict[str, Any]] = []
        for topic, scores in topic_scores.items():
            topic_avg = round(sum(scores) / len(scores))
            subject_mastery.append(
                {
                    "subject": topic,
                    "mastery": topic_avg,
                    "weakTopics": [f"{topic} Practice"] if topic_avg < 80 else [],
                }
            )

        existing_subjects = {s["subject"].lower() for s in subject_mastery}
        for pr in plan_rows:
            subj = pr["subject"]
            if subj.lower() not in existing_subjects:
                subject_mastery.append(
                    {
                        "subject": subj,
                        "mastery": 0,
                        "weakTopics": [f"{subj} Quiz"],
                    }
                )
                existing_subjects.add(subj.lower())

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

        return {
            "streakDays": stats["streak_days"],
            "totalQuizzesTaken": total_quizzes,
            "averageScore": avg_score,
            "studyHoursCompleted": round(stats["study_hours_completed"], 1),
            "subjectMastery": subject_mastery,
            "recentActivities": recent_activities,
        }
