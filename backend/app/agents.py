import json
from typing import Any, Callable, Dict, List, Optional, Tuple

from app import db, llm

AGENT_DISPLAY_NAMES = {
    "COORDINATOR": "Coordinator",
    "TUTOR": "Tutor",
    "PLANNER": "Study Planner",
    "QUIZ": "Quiz",
    "RAG": "Document Retrieval",
    "RECOMMENDATION": "Recommendations",
    "PROGRESS": "Progress",
}

TOOL_RUNNING_LABELS = {
    "search_documents": "Searching uploaded study documents",
    "get_study_progress": "Inspecting mastery and quiz analytics",
    "create_study_plan": "Generating and saving study plan",
    "update_study_plan_task": "Updating study plan task progress",
    "reschedule_study_plan": "Rebalancing study plan schedule",
    "create_quiz": "Generating and saving practice quiz",
}

STUDY_TOOLS: List[Dict[str, Any]] = [
    {
        "type": "function",
        "function": {
            "name": "search_documents",
            "description": (
                "Search the student's uploaded PDFs and study notes for relevant passages. "
                "Use when you need more context from uploaded documents or want to cross-check specific terms."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "query": {
                        "type": "string",
                        "description": "Search query or keywords to look up in the documents.",
                    },
                    "document_id": {
                        "type": "string",
                        "description": "Optional document ID to restrict search to one file.",
                    },
                    "top_k": {
                        "type": "integer",
                        "description": "Number of passages to retrieve (1-6).",
                    },
                },
                "required": ["query"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "get_study_progress",
            "description": (
                "Fetch the student's real study streak, study hours, quiz scores, weak topics (<80%), "
                "recent quiz attempts, and active study plan task completion."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "include_recent_quizzes": {
                        "type": "boolean",
                        "description": "Whether to include details of recent quizzes.",
                    }
                },
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_study_plan",
            "description": (
                "Generate and persist a structured multi-phase study plan in the student's Study Planner. "
                "Use whenever the student asks to create or build a study schedule, timetable, or revision roadmap."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "subject": {
                        "type": "string",
                        "description": "Subject or course name (e.g., 'Operating Systems').",
                    },
                    "exam_date": {
                        "type": "string",
                        "description": "Exam target or timeframe (e.g., 'In 14 Days' or 'Dec 20').",
                    },
                    "available_hours": {
                        "type": "number",
                        "description": "Hours available to study per day (default 3.0).",
                    },
                    "topics": {
                        "type": "string",
                        "description": "Comma-separated list of focus topics or syllabus items.",
                    },
                },
                "required": ["subject"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "update_study_plan_task",
            "description": (
                "Mark a task in the student's latest saved study plan as completed or incomplete."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "task_id": {
                        "type": "string",
                        "description": "Exact task ID if known (e.g., 't1').",
                    },
                    "task_title": {
                        "type": "string",
                        "description": "Task title or partial text to match when task_id is unknown.",
                    },
                    "completed": {
                        "type": "boolean",
                        "description": "True to mark complete, False to mark incomplete.",
                    },
                },
                "required": ["completed"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "reschedule_study_plan",
            "description": (
                "Rebalance and update the student's latest saved study plan with a new timeframe, "
                "daily hours, or focus adjustment while preserving completed tasks."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "new_exam_date": {
                        "type": "string",
                        "description": "Updated exam window or target date.",
                    },
                    "available_hours": {
                        "type": "number",
                        "description": "Updated daily study hours.",
                    },
                    "focus_adjustment": {
                        "type": "string",
                        "description": "Notes on what to prioritize or adjust in remaining tasks.",
                    },
                },
                "required": ["new_exam_date"],
            },
        },
    },
    {
        "type": "function",
        "function": {
            "name": "create_quiz",
            "description": (
                "Generate and save a graded multiple-choice quiz in Quiz Arena so the student can take it interactively. "
                "Use whenever the student asks to generate a quiz, test themselves, or practice MCQs on a topic."
            ),
            "parameters": {
                "type": "object",
                "properties": {
                    "topic": {
                        "type": "string",
                        "description": "Quiz topic or concept.",
                    },
                    "num_questions": {
                        "type": "integer",
                        "description": "Number of questions (1-10, default 5).",
                    },
                    "difficulty": {
                        "type": "string",
                        "enum": ["easy", "medium", "hard"],
                        "description": "Difficulty level.",
                    },
                    "document_id": {
                        "type": "string",
                        "description": "Optional document ID to ground questions in.",
                    },
                },
                "required": ["topic"],
            },
        },
    },
]


def _parse_tool_args(raw_args: str) -> Dict[str, Any]:
    if not raw_args:
        return {}
    try:
        parsed = json.loads(raw_args)
        return parsed if isinstance(parsed, dict) else {}
    except Exception:
        return {}


def execute_tool_call(
    tool_name: str,
    raw_arguments: str,
    *,
    user_id: str,
    pinned_document_id: Optional[str],
    cfg: llm.LLMConfig,
    search_chunks_fn: Callable[..., List[Dict[str, Any]]],
    generate_quiz_fn: Callable[..., List[Dict[str, Any]]],
    generate_plan_fn: Callable[..., List[Dict[str, Any]]],
) -> Tuple[Dict[str, Any], Optional[Dict[str, Any]], Dict[str, str]]:
    args = _parse_tool_args(raw_arguments)

    if tool_name == "search_documents":
        query = str(args.get("query") or "").strip()
        doc_id = str(args.get("document_id") or "").strip() or pinned_document_id
        top_k = max(1, min(int(args.get("top_k") or 4), 6))
        if not query:
            return (
                {"error": "A search query is required."},
                None,
                {"label": "Document search skipped", "detail": "Empty query"},
            )
        hits = search_chunks_fn(
            doc_id,
            query,
            top_k=top_k,
            user_id=user_id,
            llm_cfg=cfg,
        )
        chunks_out = [
            {
                "index": h["index"],
                "documentId": h.get("documentId"),
                "documentName": h.get("documentName") or "Study Document",
                "score": round(float(h.get("score", 0.0)), 3),
                "chunk": h["chunk"],
            }
            for h in hits
        ]
        artifact = (
            {
                "type": "sources",
                "query": query,
                "chunks": [
                    {
                        "index": c["index"],
                        "documentId": c["documentId"],
                        "documentName": c["documentName"],
                        "score": c["score"],
                        "preview": c["chunk"][:240] + ("..." if len(c["chunk"]) > 240 else ""),
                    }
                    for c in chunks_out
                ],
            }
            if chunks_out
            else None
        )
        doc_names = ", ".join(sorted({c["documentName"] for c in chunks_out})) if chunks_out else "None"
        return (
            {"matches": chunks_out, "count": len(chunks_out)},
            artifact,
            {
                "label": f"Searched documents ({len(chunks_out)} match{'es' if len(chunks_out) != 1 else ''})",
                "detail": doc_names if chunks_out else f"No matches for '{query}'",
            },
        )

    if tool_name == "get_study_progress":
        progress = db.get_progress(user_id)
        include_quizzes = bool(args.get("include_recent_quizzes", True))
        latest_plan = db.get_latest_study_plan(user_id)
        weak_topics = [
            {"subject": s["subject"], "mastery": s["mastery"], "weakTopics": s.get("weakTopics", [])}
            for s in progress.get("subjectMastery", [])
            if s.get("mastery", 0) < 80
        ]
        result: Dict[str, Any] = {
            "streakDays": progress["streakDays"],
            "totalQuizzesTaken": progress["totalQuizzesTaken"],
            "averageScore": progress["averageScore"],
            "studyHoursCompleted": progress["studyHoursCompleted"],
            "subjectMastery": progress["subjectMastery"],
            "weakSubjects": weak_topics,
        }
        if include_quizzes:
            quizzes = db.list_quizzes(user_id)[:5]
            result["recentQuizzes"] = [
                {
                    "id": q["id"],
                    "topic": q["topic"],
                    "difficulty": q["difficulty"],
                    "studentScore": q["studentScore"],
                    "questionCount": len(q.get("questions", [])),
                }
                for q in quizzes
            ]
        if latest_plan:
            all_tasks = [t for p in latest_plan.get("phases", []) for t in p.get("tasks", [])]
            done_count = sum(1 for t in all_tasks if t.get("completed"))
            result["latestPlan"] = {
                "id": latest_plan["id"],
                "subject": latest_plan["subject"],
                "examDate": latest_plan["examDate"],
                "completedTasks": done_count,
                "totalTasks": len(all_tasks),
            }
        return (
            result,
            None,
            {
                "label": "Loaded student progress metrics",
                "detail": f"{progress['totalQuizzesTaken']} quizzes · {progress['averageScore']}% avg · {progress['streakDays']}d streak",
            },
        )

    if tool_name == "create_study_plan":
        subject = str(args.get("subject") or "Computer Science Core").strip()
        exam_date = str(args.get("exam_date") or "In 14 Days").strip()
        try:
            available_hours = float(args.get("available_hours") or 3.0)
        except (TypeError, ValueError):
            available_hours = 3.0
        topics = str(args.get("topics") or "").strip()

        phases = generate_plan_fn(
            subject=subject,
            exam_date=exam_date,
            available_hours=available_hours,
            topics=topics,
            cfg=cfg,
        )
        saved_plan = db.save_study_plan(
            user_id=user_id,
            subject=subject,
            exam_date=exam_date,
            available_hours=available_hours,
            phases=phases,
        )
        total_tasks = sum(len(p.get("tasks", [])) for p in phases)
        artifact = {"type": "study_plan", "plan": saved_plan}
        return (
            {
                "status": "saved",
                "planId": saved_plan["id"],
                "subject": saved_plan["subject"],
                "examDate": saved_plan["examDate"],
                "availableHours": saved_plan["availableHours"],
                "phaseCount": len(phases),
                "totalTasks": total_tasks,
                "phases": phases,
            },
            artifact,
            {
                "label": f"Saved study plan for {subject}",
                "detail": f"{len(phases)} phases · {total_tasks} tasks · {exam_date}",
            },
        )

    if tool_name == "update_study_plan_task":
        latest_plan = db.get_latest_study_plan(user_id)
        if not latest_plan:
            return (
                {"error": "No saved study plan exists yet. Create a study plan first."},
                None,
                {"label": "No study plan found", "detail": "Create one first"},
            )
        completed = bool(args.get("completed", True))
        target_id = str(args.get("task_id") or "").strip()
        target_title = str(args.get("task_title") or "").strip().lower()

        matched_task = None
        for phase in latest_plan.get("phases", []):
            for task in phase.get("tasks", []):
                if target_id and task.get("id") == target_id:
                    matched_task = task
                    break
                if target_title and target_title in str(task.get("title", "")).lower():
                    matched_task = task
                    break
            if matched_task:
                break

        if not matched_task:
            return (
                {"error": "Could not find a matching task in the latest study plan."},
                None,
                {"label": "Task not found in plan", "detail": target_title or target_id or "Unknown"},
            )

        updated = db.update_study_plan_task(
            plan_id=latest_plan["id"],
            user_id=user_id,
            task_id=matched_task["id"],
            completed=completed,
        )
        artifact = {"type": "study_plan", "plan": updated} if updated else None
        state_word = "completed" if completed else "incomplete"
        return (
            {
                "status": "updated",
                "planId": latest_plan["id"],
                "taskId": matched_task["id"],
                "taskTitle": matched_task["title"],
                "completed": completed,
            },
            artifact,
            {
                "label": f"Marked task {state_word}",
                "detail": matched_task["title"],
            },
        )

    if tool_name == "reschedule_study_plan":
        latest_plan = db.get_latest_study_plan(user_id)
        if not latest_plan:
            return (
                {"error": "No existing study plan found to reschedule."},
                None,
                {"label": "No plan to reschedule", "detail": "Create a study plan first"},
            )

        new_exam_date = str(args.get("new_exam_date") or latest_plan["examDate"]).strip()
        try:
            new_hours = (
                float(args["available_hours"])
                if args.get("available_hours") is not None
                else float(latest_plan["availableHours"])
            )
        except (TypeError, ValueError):
            new_hours = float(latest_plan["availableHours"])
        adjustment = str(args.get("focus_adjustment") or "").strip()

        completed_tasks = []
        remaining_titles = []
        for phase in latest_plan.get("phases", []):
            for task in phase.get("tasks", []):
                if task.get("completed"):
                    completed_tasks.append(task)
                else:
                    remaining_titles.append(task.get("title", ""))

        topics_str = ", ".join(t for t in remaining_titles if t)
        if adjustment:
            topics_str = f"{topics_str}. Adjustment: {adjustment}" if topics_str else adjustment

        new_phases = generate_plan_fn(
            subject=latest_plan["subject"],
            exam_date=new_exam_date,
            available_hours=new_hours,
            topics=topics_str or latest_plan["subject"],
            cfg=cfg,
        )
        if completed_tasks and new_phases:
            # Preserve completed milestones at the start of Phase 1 for continuity
            new_phases[0]["tasks"] = completed_tasks + new_phases[0].get("tasks", [])

        updated = db.update_study_plan_phases(
            plan_id=latest_plan["id"],
            user_id=user_id,
            phases=new_phases,
            exam_date=new_exam_date,
            available_hours=new_hours,
        )
        artifact = {"type": "study_plan", "plan": updated} if updated else None
        return (
            {
                "status": "rescheduled",
                "planId": latest_plan["id"],
                "subject": latest_plan["subject"],
                "examDate": new_exam_date,
                "availableHours": new_hours,
                "preservedCompleted": len(completed_tasks),
                "phases": new_phases,
            },
            artifact,
            {
                "label": f"Rescheduled {latest_plan['subject']}",
                "detail": f"{new_exam_date} · {new_hours}h/day · preserved {len(completed_tasks)} done",
            },
        )

    if tool_name == "create_quiz":
        topic = str(args.get("topic") or "Computer Science Core").strip()
        try:
            num_questions = max(1, min(int(args.get("num_questions") or 5), 10))
        except (TypeError, ValueError):
            num_questions = 5
        difficulty = str(args.get("difficulty") or "medium").strip().lower()
        if difficulty not in ("easy", "medium", "hard"):
            difficulty = "medium"
        doc_id = str(args.get("document_id") or "").strip() or pinned_document_id

        hits = search_chunks_fn(
            doc_id,
            topic,
            top_k=3,
            user_id=user_id,
            llm_cfg=cfg,
        )
        doc_context = "\n---\n".join(h["chunk"] for h in hits) if hits else ""
        questions = generate_quiz_fn(
            topic=topic,
            num_questions=num_questions,
            difficulty=difficulty,
            cfg=cfg,
            doc_context=doc_context,
        )
        saved_quiz = db.save_quiz(
            user_id=user_id,
            topic=topic,
            difficulty=difficulty,
            questions=questions,
        )
        artifact = {"type": "quiz", "quiz": saved_quiz}
        return (
            {
                "status": "saved",
                "quizId": saved_quiz["id"],
                "topic": saved_quiz["topic"],
                "difficulty": saved_quiz["difficulty"],
                "questionCount": len(questions),
                "sampleQuestion": questions[0]["question"] if questions else "",
            },
            artifact,
            {
                "label": f"Created {len(questions)}-question quiz",
                "detail": f"{topic} ({difficulty})",
            },
        )

    return (
        {"error": f"Unknown tool '{tool_name}'."},
        None,
        {"label": f"Unknown tool {tool_name}", "detail": "Skipped"},
    )


def run_agent_pipeline(
    *,
    user_id: str,
    user_text: str,
    prior_history: List[Dict[str, Any]],
    document_id: Optional[str],
    cfg: llm.LLMConfig,
    stream: bool,
    emit: Callable[[Dict[str, Any]], None],
    route_fn: Callable[[str, bool, llm.LLMConfig], Tuple[str, str]],
    build_system_prompt_fn: Callable[..., str],
    format_history_fn: Callable[[Optional[List[Dict[str, Any]]], int], List[Dict[str, str]]],
    search_chunks_fn: Callable[..., List[Dict[str, Any]]],
    generate_quiz_fn: Callable[..., List[Dict[str, Any]]],
    generate_plan_fn: Callable[..., List[Dict[str, Any]]],
) -> Dict[str, Any]:
    """Run routing, retrieval, tool-calling loop, and response generation with transparent steps."""
    steps: List[Dict[str, Any]] = []
    artifacts: List[Dict[str, Any]] = []

    def push_step(step_obj: Dict[str, Any]) -> None:
        for i, existing in enumerate(steps):
            if existing["id"] == step_obj["id"]:
                steps[i] = step_obj
                break
        else:
            steps.append(step_obj)
        emit({"type": "step", "step": step_obj})

    # 1. Route to specialist agent
    push_step(
        {
            "id": "route",
            "kind": "routing",
            "status": "running",
            "label": "Analyzing prompt and selecting specialist",
        }
    )
    agent, routing_reason = route_fn(user_text, bool(document_id), cfg)
    agent_label = AGENT_DISPLAY_NAMES.get(agent, agent.title())
    push_step(
        {
            "id": "route",
            "kind": "routing",
            "status": "done",
            "agent": agent,
            "label": f"Routed to {agent_label} Agent",
            "detail": routing_reason,
        }
    )
    reason_banner = f"{cfg.provider_label} ({cfg.model}) • {routing_reason}"
    emit({"type": "agent", "agent": agent, "delegationReason": reason_banner})

    # 2. Pre-fetch RAG chunks when pinned document or RAG agent
    doc_context = ""
    if document_id or agent == "RAG":
        push_step(
            {
                "id": "rag_prefetch",
                "kind": "retrieval",
                "status": "running",
                "label": "Searching indexed study documents",
            }
        )
        hits = search_chunks_fn(
            document_id,
            user_text,
            top_k=3,
            user_id=user_id,
            llm_cfg=cfg,
        )
        if hits:
            doc_context = "\n\n".join(
                f"[{h.get('documentName') or 'Document'} • Chunk #{h['index']}]: {h['chunk']}"
                for h in hits
            )
            sources_artifact = {
                "type": "sources",
                "query": user_text,
                "chunks": [
                    {
                        "index": h["index"],
                        "documentId": h.get("documentId"),
                        "documentName": h.get("documentName") or "Study Document",
                        "score": round(float(h.get("score", 0.0)), 3),
                        "preview": h["chunk"][:240] + ("..." if len(h["chunk"]) > 240 else ""),
                    }
                    for h in hits
                ],
            }
            artifacts.append(sources_artifact)
            emit({"type": "artifact", "artifact": sources_artifact})
            doc_names = ", ".join(sorted({c["documentName"] for c in sources_artifact["chunks"]}))
            push_step(
                {
                    "id": "rag_prefetch",
                    "kind": "retrieval",
                    "status": "done",
                    "label": f"Retrieved {len(hits)} document passage(s)",
                    "detail": doc_names,
                }
            )
        else:
            push_step(
                {
                    "id": "rag_prefetch",
                    "kind": "retrieval",
                    "status": "done",
                    "label": "No matching document passages found",
                    "detail": "Answering from general knowledge",
                }
            )

    # 3. Pre-fetch live progress snapshot for Progress / Recommendation agents
    progress_snapshot = None
    if agent in ("PROGRESS", "RECOMMENDATION"):
        push_step(
            {
                "id": "progress_prefetch",
                "kind": "retrieval",
                "status": "running",
                "label": "Loading student mastery analytics",
            }
        )
        progress_snapshot = db.get_progress(user_id)
        push_step(
            {
                "id": "progress_prefetch",
                "kind": "retrieval",
                "status": "done",
                "label": "Loaded live study metrics",
                "detail": f"{progress_snapshot['totalQuizzesTaken']} quizzes · {progress_snapshot['averageScore']}% avg",
            }
        )

    # 4. Build conversation messages and run tool-calling loop
    system_prompt = build_system_prompt_fn(
        agent=agent,
        doc_context=doc_context,
        progress_snapshot=progress_snapshot,
        with_tools=True,
    )
    messages: List[Dict[str, Any]] = [{"role": "system", "content": system_prompt}]
    messages.extend(format_history_fn(prior_history, 10))
    messages.append({"role": "user", "content": user_text})

    final_content = ""
    streamed_parts: List[str] = []
    max_tool_rounds = 3

    for round_idx in range(max_tool_rounds + 1):
        allow_tools = round_idx < max_tool_rounds
        step_id = f"llm_{round_idx}"
        push_step(
            {
                "id": step_id,
                "kind": "generation",
                "status": "running",
                "label": (
                    "Generating response"
                    if round_idx == 0
                    else "Synthesizing tool results into answer"
                ),
            }
        )

        round_content = ""
        tool_calls: List[Dict[str, Any]] = []

        if stream:
            emitted_sep = False
            for ev in llm.stream_chat_completion_with_tools(
                messages=messages,
                config=cfg,
                tools=STUDY_TOOLS if allow_tools else None,
            ):
                if ev["type"] == "token":
                    if not emitted_sep and streamed_parts:
                        streamed_parts.append("\n\n")
                        emit({"type": "token", "content": "\n\n"})
                    emitted_sep = True
                    streamed_parts.append(ev["content"])
                    emit({"type": "token", "content": ev["content"]})
                elif ev["type"] == "finish":
                    round_content = ev.get("content") or ""
                    tool_calls = ev.get("tool_calls") or []
        else:
            res = llm.chat_completion_with_tools(
                messages=messages,
                config=cfg,
                tools=STUDY_TOOLS if allow_tools else None,
            )
            round_content = res.get("content") or ""
            tool_calls = res.get("tool_calls") or []
            if round_content:
                if streamed_parts:
                    streamed_parts.append("\n\n")
                streamed_parts.append(round_content)

        if tool_calls and allow_tools:
            tool_names = ", ".join(tc["function"]["name"] for tc in tool_calls)
            push_step(
                {
                    "id": step_id,
                    "kind": "generation",
                    "status": "done",
                    "label": "Planned tool action",
                    "detail": tool_names,
                }
            )
            messages.append(
                {
                    "role": "assistant",
                    "content": round_content or None,
                    "tool_calls": tool_calls,
                }
            )

            for tc in tool_calls:
                t_name = tc["function"]["name"]
                t_id = tc["id"]
                t_step_id = f"tool_{round_idx}_{t_id}"
                push_step(
                    {
                        "id": t_step_id,
                        "kind": "tool",
                        "status": "running",
                        "toolName": t_name,
                        "label": TOOL_RUNNING_LABELS.get(t_name, f"Running {t_name}"),
                    }
                )
                try:
                    t_result, artifact, summary = execute_tool_call(
                        t_name,
                        tc["function"]["arguments"],
                        user_id=user_id,
                        pinned_document_id=document_id,
                        cfg=cfg,
                        search_chunks_fn=search_chunks_fn,
                        generate_quiz_fn=generate_quiz_fn,
                        generate_plan_fn=generate_plan_fn,
                    )
                    if artifact:
                        artifacts.append(artifact)
                        emit({"type": "artifact", "artifact": artifact})
                    push_step(
                        {
                            "id": t_step_id,
                            "kind": "tool",
                            "status": "done",
                            "toolName": t_name,
                            "label": summary["label"],
                            "detail": summary.get("detail"),
                        }
                    )
                except Exception as exc:
                    t_result = {"error": str(exc)}
                    push_step(
                        {
                            "id": t_step_id,
                            "kind": "tool",
                            "status": "error",
                            "toolName": t_name,
                            "label": f"{t_name} failed",
                            "detail": str(exc)[:120],
                        }
                    )

                messages.append(
                    {
                        "role": "tool",
                        "tool_call_id": t_id,
                        "name": t_name,
                        "content": json.dumps(t_result),
                    }
                )
            continue

        final_content = "".join(streamed_parts).strip() or round_content.strip()
        if not final_content and artifacts:
            # Fallback summary if model returned empty text after executing a tool
            final_content = "Completed the requested action. You can open the result directly below."
            if stream:
                emit({"type": "token", "content": final_content})
        elif not final_content:
            raise llm.LLMError("LLM provider returned an empty response.", status_code=502)

        push_step(
            {
                "id": step_id,
                "kind": "generation",
                "status": "done",
                "label": "Completed response",
            }
        )
        break

    return {
        "agent": agent,
        "delegationReason": reason_banner,
        "coordinatorNote": f"Coordinator analyzed student prompt -> Routed to specialized {agent} Agent.",
        "content": final_content,
        "steps": steps,
        "artifacts": artifacts,
    }
