import asyncio
import io
import json
import os
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

BACKEND_DIR = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(BACKEND_DIR))


async def _asgi_call(app, method: str, path: str, body=None, headers=None):
    raw_headers = []
    if body is not None:
        raw_body = json.dumps(body).encode("utf-8")
        raw_headers.append((b"content-type", b"application/json"))
        raw_headers.append((b"content-length", str(len(raw_body)).encode("ascii")))
    else:
        raw_body = b""

    for k, v in (headers or {}).items():
        raw_headers.append((k.lower().encode("ascii"), v.encode("utf-8")))

    if "?" in path:
        clean_path, query_str = path.split("?", 1)
    else:
        clean_path, query_str = path, ""

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": clean_path,
        "raw_path": clean_path.encode("ascii"),
        "query_string": query_str.encode("ascii"),
        "headers": raw_headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    sent_body = False
    status_code = 500
    response_chunks = []
    done_event = asyncio.Event()

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        await done_event.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            response_chunks.append(message.get("body", b""))
            if not message.get("more_body", False):
                done_event.set()

    await app(scope, receive, send)
    payload_bytes = b"".join(response_chunks)
    return status_code, json.loads(payload_bytes.decode("utf-8")) if payload_bytes else None


class FakeHTTPResponse:
    def __init__(self, payload: dict):
        self._bytes = json.dumps(payload).encode("utf-8")

    def read(self):
        return self._bytes

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


class FakeSSEHTTPResponse:
    def __init__(self, lines: list[str]):
        self._lines = [line.encode("utf-8") for line in lines]
        self._idx = 0

    def readline(self):
        if self._idx >= len(self._lines):
            return b""
        line = self._lines[self._idx]
        self._idx += 1
        return line

    def read(self):
        rest = b"".join(self._lines[self._idx :])
        self._idx = len(self._lines)
        return rest

    def __enter__(self):
        return self

    def __exit__(self, exc_type, exc, tb):
        return False


async def _asgi_stream_call(app, method: str, path: str, body=None, headers=None):
    raw_headers = []
    if body is not None:
        raw_body = json.dumps(body).encode("utf-8")
        raw_headers.append((b"content-type", b"application/json"))
        raw_headers.append((b"content-length", str(len(raw_body)).encode("ascii")))
    else:
        raw_body = b""

    for k, v in (headers or {}).items():
        raw_headers.append((k.lower().encode("ascii"), v.encode("utf-8")))

    scope = {
        "type": "http",
        "asgi": {"version": "3.0"},
        "http_version": "1.1",
        "method": method.upper(),
        "scheme": "http",
        "path": path,
        "raw_path": path.encode("ascii"),
        "query_string": b"",
        "headers": raw_headers,
        "client": ("127.0.0.1", 12345),
        "server": ("testserver", 80),
    }

    sent_body = False
    status_code = 500
    response_chunks = []
    done_event = asyncio.Event()

    async def receive():
        nonlocal sent_body
        if not sent_body:
            sent_body = True
            return {"type": "http.request", "body": raw_body, "more_body": False}
        await done_event.wait()
        return {"type": "http.disconnect"}

    async def send(message):
        nonlocal status_code
        if message["type"] == "http.response.start":
            status_code = message["status"]
        elif message["type"] == "http.response.body":
            response_chunks.append(message.get("body", b""))
            if not message.get("more_body", False):
                done_event.set()

    await app(scope, receive, send)
    raw_text = b"".join(response_chunks).decode("utf-8")
    events = []
    for block in raw_text.split("\n\n"):
        for line in block.splitlines():
            if line.startswith("data:"):
                data_str = line[5:].strip()
                if data_str and data_str != "[DONE]":
                    events.append(json.loads(data_str))
    return status_code, events


class BackendAPITests(unittest.TestCase):
    @classmethod
    def setUpClass(cls):
        cls.tmpdir = tempfile.TemporaryDirectory()
        os.environ["STUDYMATE_DB_PATH"] = os.path.join(cls.tmpdir.name, "test.db")
        os.environ["STUDYMATE_JWT_SECRET"] = "test-secret-key"

        from app import db, llm, main

        cls.db = db
        cls.llm = llm
        cls.main = main
        cls.db.init_db()

        code, demo = cls.request("POST", "/api/auth/demo")
        assert code == 200
        cls.token = demo["token"]

    @classmethod
    def tearDownClass(cls):
        cls.tmpdir.cleanup()

    @classmethod
    def request(cls, method: str, path: str, body=None, token: str = None):
        headers = {}
        if token:
            headers["Authorization"] = f"Bearer {token}"
        return asyncio.run(_asgi_call(cls.main.app, method, path, body=body, headers=headers))

    def test_env_file_loading(self):
        env_path = Path(self.tmpdir.name) / ".env"
        env_path.write_text(
            'LLM_BASE_URL="https://api.groq.com/openai/v1"\n'
            "LLM_API_KEY=gsk_from_dotenv\n"
            "LLM_MODEL=llama-3.3-70b-versatile\n",
            encoding="utf-8",
        )
        with patch.object(self.llm, "REPO_ROOT", Path(self.tmpdir.name)), patch.object(
            self.llm, "BACKEND_DIR", Path(self.tmpdir.name) / "missing"
        ), patch.dict(
            os.environ,
            {"LLM_BASE_URL": "", "LLM_API_KEY": "", "LLM_MODEL": ""},
            clear=False,
        ):
            cfg = self.llm.resolve_llm_config()
            self.assertEqual(cfg.base_url, "https://api.groq.com/openai/v1")
            self.assertEqual(cfg.api_key, "gsk_from_dotenv")
            self.assertEqual(cfg.model, "llama-3.3-70b-versatile")
            self.assertEqual(cfg.provider_label, "Groq")
            self.assertTrue(cfg.is_configured)

    def test_missing_api_key_returns_503_not_hardcoded_answer(self):
        with patch.dict(
            os.environ,
            {
                "LLM_BASE_URL": "https://api.groq.com/openai/v1",
                "LLM_API_KEY": "",
                "GROQ_API_KEY": "",
                "OPENAI_API_KEY": "",
                "LLM_MODEL": "llama-3.3-70b-versatile",
            },
            clear=False,
        ), patch.object(self.llm, "load_env_files", return_value=None):
            code, cfg = self.request("GET", "/api/config")
            self.assertEqual(code, 200)
            self.assertFalse(cfg["configured"])

            code, chat_err = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "Explain Dijkstra"},
                token=self.token,
            )
            self.assertEqual(code, 503)
            self.assertIn("LLM_API_KEY", chat_err["detail"])

            code, quiz_err = self.request(
                "POST",
                "/api/quizzes/generate",
                {"topic": "OS", "numQuestions": 1},
                token=self.token,
            )
            self.assertEqual(code, 503)

            code, plan_err = self.request(
                "POST",
                "/api/plans/generate",
                {"subject": "OS"},
                token=self.token,
            )
            self.assertEqual(code, 503)

            code, stream_err = self.request(
                "POST",
                "/api/coordinator/chat/stream",
                {"message": "Explain Dijkstra"},
                token=self.token,
            )
            self.assertEqual(code, 503)
            self.assertIn("LLM_API_KEY", stream_err["detail"])

    def test_chat_quiz_plan_rag_and_progress_via_openai_compatible_api(self):
        recorded = []

        def fake_urlopen(req, timeout=45, context=None):
            body = json.loads(req.data.decode("utf-8"))
            recorded.append(
                {
                    "url": req.full_url,
                    "auth": req.headers.get("Authorization"),
                    "user_agent": req.headers.get("User-agent"),
                    "body": body,
                }
            )
            messages = body.get("messages", [])
            system_msg = messages[0]["content"] if messages else ""
            user_msg = messages[-1]["content"] if messages else ""

            if "Coordinator router" in system_msg:
                if "pinned document selected: yes" in user_msg.lower() or "notes" in user_msg.lower():
                    content = json.dumps({"agent": "RAG", "reason": "Document Q&A"})
                else:
                    content = json.dumps({"agent": "TUTOR", "reason": "Concept explanation"})
            elif "Quiz Agent" in system_msg and "questions" in user_msg:
                content = json.dumps(
                    {
                        "questions": [
                            {
                                "id": 1,
                                "question": "LLM-generated test question on Deadlocks?",
                                "options": ["Opt A", "Opt B", "Opt C", "Opt D"],
                                "correctAnswer": 2,
                                "explanation": "Opt C is correct per LLM.",
                            }
                        ]
                    }
                )
            elif "Study Planner Agent" in system_msg and "phases" in user_msg:
                content = json.dumps(
                    {
                        "phases": [
                            {
                                "phase": "Phase 1: LLM Foundations",
                                "days": "Day 1 - 3",
                                "focus": "Concurrency",
                                "tasks": [
                                    {
                                        "id": "t1",
                                        "title": "Review mutex invariants",
                                        "duration": "45 min",
                                        "completed": False,
                                    }
                                ],
                            }
                        ]
                    }
                )
            else:
                content = f"LLM_REPLY: {user_msg} | SYS_HAS_CHUNK={'Chunk #1' in system_msg}"

            return FakeHTTPResponse(
                {
                    "id": "chatcmpl-test",
                    "choices": [{"message": {"role": "assistant", "content": content}}],
                }
            )

        with patch.dict(
            os.environ,
            {
                "LLM_BASE_URL": "https://api.groq.com/openai/v1",
                "LLM_API_KEY": "gsk_test_secret_123",
                "LLM_MODEL": "llama-3.3-70b-versatile",
            },
            clear=False,
        ), patch.object(self.llm, "load_env_files", return_value=None), patch(
            "urllib.request.urlopen", side_effect=fake_urlopen
        ):
            code, cfg = self.request("GET", "/api/config")
            self.assertEqual(code, 200)
            self.assertTrue(cfg["configured"])
            self.assertEqual(cfg["provider"], "Groq")
            self.assertEqual(cfg["model"], "llama-3.3-70b-versatile")

            # 1. Chat (Tutor)
            code, chat_res = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "Explain semaphores"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(chat_res["agent"], "TUTOR")
            self.assertIn("LLM_REPLY: Explain semaphores", chat_res["content"])
            self.assertEqual(
                recorded[0]["url"],
                "https://api.groq.com/openai/v1/chat/completions",
            )
            self.assertEqual(recorded[0]["auth"], "Bearer gsk_test_secret_123")

            # 2. RAG Document + Chat grounded in uploaded document
            user_id = self.main.resolve_user_id(f"Bearer {self.token}")
            doc = self.db.save_document(
                user_id=user_id,
                name="os_notes.txt",
                size="1.0 KB",
                chunks=["A mutex provides mutual exclusion for critical sections."],
            )
            code, rag_res = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "What does my notes say about mutex?", "documentId": doc["id"]},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(rag_res["agent"], "RAG")
            self.assertIn("SYS_HAS_CHUNK=True", rag_res["content"])

            # 3. Quiz generation via LLM
            code, quiz = self.request(
                "POST",
                "/api/quizzes/generate",
                {"topic": "Deadlocks", "numQuestions": 1, "difficulty": "medium"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(len(quiz["questions"]), 1)
            self.assertEqual(
                quiz["questions"][0]["question"],
                "LLM-generated test question on Deadlocks?",
            )

            # 4. Study Plan generation via LLM
            code, plan = self.request(
                "POST",
                "/api/plans/generate",
                {"subject": "Operating Systems"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(plan["phases"][0]["phase"], "Phase 1: LLM Foundations")

            # 5. Real DB progress (no fabricated 14 quizzes)
            code, progress = self.request("GET", "/api/progress", token=self.token)
            self.assertEqual(code, 200)
            self.assertEqual(progress["totalQuizzesTaken"], 0)
            self.assertGreater(len(progress["recentActivities"]), 0)

    def test_multi_session_new_chat_and_history(self):
        def fake_urlopen(req, timeout=45, context=None):
            payload = json.loads(req.data.decode("utf-8"))
            sys_prompt = payload["messages"][0]["content"]
            user_prompt = payload["messages"][-1]["content"]
            if "Coordinator router" in sys_prompt:
                content = json.dumps({"agent": "TUTOR", "reason": "Test routing"})
            else:
                turn_count = len(payload["messages"]) - 1
                content = f"REPLY({turn_count}): {user_prompt}"
            return FakeHTTPResponse(
                {
                    "id": "chatcmpl-session-test",
                    "choices": [{"message": {"role": "assistant", "content": content}}],
                }
            )

        with patch.dict(
            os.environ,
            {
                "LLM_BASE_URL": "https://api.groq.com/openai/v1",
                "LLM_API_KEY": "gsk_test_secret_123",
                "LLM_MODEL": "llama-3.3-70b-versatile",
            },
            clear=False,
        ), patch.object(self.llm, "load_env_files", return_value=None), patch(
            "urllib.request.urlopen", side_effect=fake_urlopen
        ):
            # 1. First chat creates a session automatically
            code, first = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "What is virtual memory paging?"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            s1_id = first["sessionId"]
            self.assertTrue(s1_id)
            self.assertEqual(first["session"]["title"], "What is virtual memory paging?")

            # 2. Start a New Chat session explicitly and send a message
            code, s2 = self.request(
                "POST",
                "/api/coordinator/sessions",
                {"title": "New chat"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            s2_id = s2["id"]
            self.assertNotEqual(s1_id, s2_id)

            code, second = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "Explain Dijkstra shortest path", "sessionId": s2_id},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(second["sessionId"], s2_id)
            self.assertEqual(second["session"]["title"], "Explain Dijkstra shortest path")
            # New session should have only 1 user turn (not prior session's history)
            self.assertTrue(second["content"].startswith("REPLY(1):"))

            # 3. Verify sessions list and per-session history isolation
            code, sessions = self.request("GET", "/api/coordinator/sessions", token=self.token)
            self.assertEqual(code, 200)
            session_ids = [s["id"] for s in sessions]
            self.assertIn(s1_id, session_ids)
            self.assertIn(s2_id, session_ids)

            code, hist1 = self.request(
                "GET", f"/api/coordinator/history?session_id={s1_id}", token=self.token
            )
            self.assertEqual(code, 200)
            self.assertEqual(len(hist1), 2)
            self.assertEqual(hist1[0]["content"], "What is virtual memory paging?")

            code, hist2 = self.request(
                "GET", f"/api/coordinator/history?session_id={s2_id}", token=self.token
            )
            self.assertEqual(code, 200)
            self.assertEqual(len(hist2), 2)
            self.assertEqual(hist2[0]["content"], "Explain Dijkstra shortest path")

            # 4. Delete session 2 and verify session 1 remains
            code, del_res = self.request(
                "DELETE", f"/api/coordinator/sessions/{s2_id}", token=self.token
            )
            self.assertEqual(code, 200)
            self.assertEqual(del_res["status"], "deleted")

            code, remaining = self.request("GET", "/api/coordinator/sessions", token=self.token)
            self.assertEqual(code, 200)
            remaining_ids = [s["id"] for s in remaining]
            self.assertIn(s1_id, remaining_ids)
            self.assertNotIn(s2_id, remaining_ids)

    def test_sse_streaming_with_tool_calling_and_transparent_steps(self):
        def fake_urlopen(req, timeout=45, context=None):
            payload = json.loads(req.data.decode("utf-8"))
            messages = payload.get("messages", [])
            sys_prompt = messages[0]["content"] if messages else ""
            is_stream = bool(payload.get("stream"))

            if "Coordinator router" in sys_prompt:
                return FakeHTTPResponse(
                    {
                        "id": "route-1",
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": json.dumps(
                                        {"agent": "QUIZ", "reason": "Student requested a quiz"}
                                    ),
                                }
                            }
                        ],
                    }
                )

            if "Quiz Agent in StudyMate AI. Generate rigorous" in sys_prompt:
                return FakeHTTPResponse(
                    {
                        "id": "quiz-gen-1",
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": json.dumps(
                                        {
                                            "questions": [
                                                {
                                                    "id": 1,
                                                    "question": "Which condition is NOT a Coffman deadlock condition?",
                                                    "options": [
                                                        "Mutual Exclusion",
                                                        "Hold and Wait",
                                                        "Preemption",
                                                        "Circular Wait",
                                                    ],
                                                    "correctAnswer": 2,
                                                    "explanation": "Deadlock requires NO preemption.",
                                                }
                                            ]
                                        }
                                    ),
                                }
                            }
                        ],
                    }
                )

            if is_stream:
                has_tool_result = any(m.get("role") == "tool" for m in messages)
                if not has_tool_result:
                    # Emit tool_call delta chunks for create_quiz
                    c1 = json.dumps(
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "id": "call_quiz_1",
                                                "type": "function",
                                                "function": {"name": "create_quiz", "arguments": '{"topic": '},
                                            }
                                        ]
                                    }
                                }
                            ]
                        }
                    )
                    c2 = json.dumps(
                        {
                            "choices": [
                                {
                                    "delta": {
                                        "tool_calls": [
                                            {
                                                "index": 0,
                                                "function": {
                                                    "arguments": '"Deadlocks", "num_questions": 1, "difficulty": "medium"}'
                                                },
                                            }
                                        ]
                                    }
                                }
                            ]
                        }
                    )
                    return FakeSSEHTTPResponse(
                        [f"data: {c1}\n", "\n", f"data: {c2}\n", "\n", "data: [DONE]\n", "\n"]
                    )
                else:
                    t1 = json.dumps({"choices": [{"delta": {"content": "I created "}}]})
                    t2 = json.dumps({"choices": [{"delta": {"content": "your Deadlocks quiz."}}]})
                    return FakeSSEHTTPResponse(
                        [f"data: {t1}\n", "\n", f"data: {t2}\n", "\n", "data: [DONE]\n", "\n"]
                    )

            return FakeHTTPResponse(
                {"choices": [{"message": {"role": "assistant", "content": "Fallback"}}]}
            )

        with patch.dict(
            os.environ,
            {
                "LLM_BASE_URL": "https://api.groq.com/openai/v1",
                "LLM_API_KEY": "gsk_test_secret_123",
                "LLM_MODEL": "llama-3.3-70b-versatile",
            },
            clear=False,
        ), patch.object(self.llm, "load_env_files", return_value=None), patch(
            "urllib.request.urlopen", side_effect=fake_urlopen
        ):
            status, events = asyncio.run(
                _asgi_stream_call(
                    self.main.app,
                    "POST",
                    "/api/coordinator/chat/stream",
                    body={"message": "Create a 1-question quiz on Deadlocks"},
                    headers={"Authorization": f"Bearer {self.token}"},
                )
            )
            self.assertEqual(status, 200)

            event_types = [e["type"] for e in events]
            self.assertIn("step", event_types)
            self.assertIn("agent", event_types)
            self.assertIn("artifact", event_types)
            self.assertIn("token", event_types)
            self.assertIn("done", event_types)

            tokens = "".join(e["content"] for e in events if e["type"] == "token")
            self.assertEqual(tokens, "I created your Deadlocks quiz.")

            quiz_artifacts = [
                e["artifact"]
                for e in events
                if e["type"] == "artifact" and e["artifact"].get("type") == "quiz"
            ]
            self.assertEqual(len(quiz_artifacts), 1)
            quiz_id = quiz_artifacts[0]["quiz"]["id"]

            # Verify quiz persisted in DB and fetchable by ID
            code, fetched_quiz = self.request("GET", f"/api/quizzes/{quiz_id}", token=self.token)
            self.assertEqual(code, 200)
            self.assertEqual(fetched_quiz["topic"], "Deadlocks")
            self.assertEqual(len(fetched_quiz["questions"]), 1)

            done_ev = [e for e in events if e["type"] == "done"][0]
            saved_msg = done_ev["message"]
            self.assertEqual(saved_msg["content"], "I created your Deadlocks quiz.")
            self.assertTrue(any(s.get("toolName") == "create_quiz" for s in saved_msg["steps"]))

            # Verify history endpoint preserves steps and artifacts
            session_id = done_ev["sessionId"]
            code, hist = self.request(
                "GET", f"/api/coordinator/history?session_id={session_id}", token=self.token
            )
            self.assertEqual(code, 200)
            assistant_hist = hist[-1]
            self.assertTrue(len(assistant_hist["steps"]) >= 3)
            self.assertEqual(assistant_hist["artifacts"][0]["type"], "quiz")

    def test_planner_tools_create_and_reschedule_plan(self):
        def fake_urlopen(req, timeout=45, context=None):
            payload = json.loads(req.data.decode("utf-8"))
            messages = payload.get("messages", [])
            sys_prompt = messages[0]["content"] if messages else ""

            if "Coordinator router" in sys_prompt:
                return FakeHTTPResponse(
                    {
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": json.dumps(
                                        {"agent": "PLANNER", "reason": "Study plan request"}
                                    ),
                                }
                            }
                        ]
                    }
                )

            if "Study Planner Agent in StudyMate AI. Generate realistic" in sys_prompt:
                return FakeHTTPResponse(
                    {
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": json.dumps(
                                        {
                                            "phases": [
                                                {
                                                    "phase": "Phase 1: Core",
                                                    "days": "Day 1 - 5",
                                                    "focus": "Scheduling",
                                                    "tasks": [
                                                        {
                                                            "id": "t1",
                                                            "title": "Read CPU scheduling notes",
                                                            "duration": "45 min",
                                                            "completed": False,
                                                        }
                                                    ],
                                                }
                                            ]
                                        }
                                    ),
                                }
                            }
                        ]
                    }
                )

            has_tool_result = any(m.get("role") == "tool" for m in messages)
            if not has_tool_result:
                return FakeHTTPResponse(
                    {
                        "choices": [
                            {
                                "message": {
                                    "role": "assistant",
                                    "content": "",
                                    "tool_calls": [
                                        {
                                            "id": "call_plan_1",
                                            "type": "function",
                                            "function": {
                                                "name": "create_study_plan",
                                                "arguments": json.dumps(
                                                    {
                                                        "subject": "Operating Systems",
                                                        "exam_date": "In 10 Days",
                                                        "available_hours": 2.5,
                                                    }
                                                ),
                                            },
                                        }
                                    ],
                                }
                            }
                        ]
                    }
                )

            return FakeHTTPResponse(
                {
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "Saved your Operating Systems study plan.",
                            }
                        }
                    ]
                }
            )

        with patch.dict(
            os.environ,
            {
                "LLM_BASE_URL": "https://api.groq.com/openai/v1",
                "LLM_API_KEY": "gsk_test_secret_123",
                "LLM_MODEL": "llama-3.3-70b-versatile",
            },
            clear=False,
        ), patch.object(self.llm, "load_env_files", return_value=None), patch(
            "urllib.request.urlopen", side_effect=fake_urlopen
        ):
            code, chat_res = self.request(
                "POST",
                "/api/coordinator/chat",
                {"message": "Build an Operating Systems study plan for 10 days"},
                token=self.token,
            )
            self.assertEqual(code, 200)
            self.assertEqual(chat_res["agent"], "PLANNER")
            self.assertEqual(chat_res["artifacts"][0]["type"], "study_plan")
            plan_id = chat_res["artifacts"][0]["plan"]["id"]

            code, fetched_plan = self.request("GET", f"/api/plans/{plan_id}", token=self.token)
            self.assertEqual(code, 200)
            self.assertEqual(fetched_plan["subject"], "Operating Systems")

            # Verify direct execution of update_study_plan_task, reschedule_study_plan, get_study_progress, search_documents
            from app import agents

            user_id = self.main.resolve_user_id(f"Bearer {self.token}")
            self.db.save_document(
                user_id=user_id,
                name="sched.txt",
                size="0.5 KB",
                chunks=["Round robin scheduling uses a fixed time quantum."],
            )
            cfg = self.llm.LLMConfig(
                base_url="https://api.groq.com/openai/v1",
                api_key="gsk_test_secret_123",
                model="llama-3.3-70b-versatile",
            )

            upd_res, upd_art, _ = agents.execute_tool_call(
                "update_study_plan_task",
                json.dumps({"task_title": "CPU scheduling", "completed": True}),
                user_id=user_id,
                pinned_document_id=None,
                cfg=cfg,
                search_chunks_fn=self.main.search_chunks,
                generate_quiz_fn=self.main._generate_quiz_with_llm,
                generate_plan_fn=self.main._generate_plan_with_llm,
            )
            self.assertEqual(upd_res["status"], "updated")
            self.assertTrue(upd_art["plan"]["phases"][0]["tasks"][0]["completed"])

            resch_res, resch_art, _ = agents.execute_tool_call(
                "reschedule_study_plan",
                json.dumps({"new_exam_date": "In 21 Days", "available_hours": 1.5}),
                user_id=user_id,
                pinned_document_id=None,
                cfg=cfg,
                search_chunks_fn=self.main.search_chunks,
                generate_quiz_fn=self.main._generate_quiz_with_llm,
                generate_plan_fn=self.main._generate_plan_with_llm,
            )
            self.assertEqual(resch_res["status"], "rescheduled")
            self.assertEqual(resch_art["plan"]["examDate"], "In 21 Days")

            prog_res, _, _ = agents.execute_tool_call(
                "get_study_progress",
                "{}",
                user_id=user_id,
                pinned_document_id=None,
                cfg=cfg,
                search_chunks_fn=self.main.search_chunks,
                generate_quiz_fn=self.main._generate_quiz_with_llm,
                generate_plan_fn=self.main._generate_plan_with_llm,
            )
            self.assertIn("latestPlan", prog_res)

            src_res, src_art, _ = agents.execute_tool_call(
                "search_documents",
                json.dumps({"query": "time quantum", "top_k": 2}),
                user_id=user_id,
                pinned_document_id=None,
                cfg=cfg,
                search_chunks_fn=self.main.search_chunks,
                generate_quiz_fn=self.main._generate_quiz_with_llm,
                generate_plan_fn=self.main._generate_plan_with_llm,
            )
            self.assertGreaterEqual(src_res["count"], 1)
            self.assertEqual(src_art["type"], "sources")


if __name__ == "__main__":
    unittest.main()
