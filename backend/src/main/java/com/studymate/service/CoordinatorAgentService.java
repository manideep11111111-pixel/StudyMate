package com.studymate.service;

import com.studymate.model.AgentType;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.List;
import java.util.Map;

@Service
public class CoordinatorAgentService {

    private final TutorAgentService tutorAgentService;
    private final StudyPlannerAgentService studyPlannerAgentService;
    private final QuizAgentService quizAgentService;
    private final PdfRagAgentService pdfRagAgentService;
    private final RecommendationAgentService recommendationAgentService;
    private final ProgressAgentService progressAgentService;

    public CoordinatorAgentService(
            TutorAgentService tutorAgentService,
            StudyPlannerAgentService studyPlannerAgentService,
            QuizAgentService quizAgentService,
            PdfRagAgentService pdfRagAgentService,
            RecommendationAgentService recommendationAgentService,
            ProgressAgentService progressAgentService) {
        this.tutorAgentService = tutorAgentService;
        this.studyPlannerAgentService = studyPlannerAgentService;
        this.quizAgentService = quizAgentService;
        this.pdfRagAgentService = pdfRagAgentService;
        this.recommendationAgentService = recommendationAgentService;
        this.progressAgentService = progressAgentService;
    }

    public Map<String, Object> processStudentRequest(String message, String documentId) {
        String lower = message.toLowerCase().trim();
        String time = LocalDateTime.now().format(DateTimeFormatter.ofPattern("hh:mm a"));

        List<String> greetings = List.of("hi", "hello", "hey", "hola", "greetings", "good morning", "good evening", "howdy");
        if (greetings.contains(lower) || greetings.stream().anyMatch(g -> lower.startsWith(g + " "))) {
            return Map.of(
                    "agent", "COORDINATOR",
                    "delegationReason", "Welcome & Intent Discovery",
                    "content", "👋 **Hello! Welcome to StudyMate AI.**\n\nI am your personalized academic assistant. How can I assist you with your studies today?\n- 🧠 **Ask a doubt** (e.g., *Explain Dijkstra's algorithm*)\n- 📅 **Create a timetable** (e.g., *Generate a 14-day study plan*)\n- 🎯 **Practice quizzes** (e.g., *Quiz me on Operating System Deadlocks*)\n- 📄 **Upload notes / PDFs** in the **RAG Documents** tab to ask questions based on your lecture slides!",
                    "timestamp", time,
                    "coordinatorNote", "Greeting recognized. Awaiting student learning request."
            );
        }

        AgentType delegatedAgent = AgentType.TUTOR;
        String delegationReason = "Concept explanation, doubts resolution, and intuitive breakdown";
        String content;

        if (lower.contains("plan") || lower.contains("schedule") || lower.contains("timetable") || lower.contains("exam") || lower.contains("calendar")) {
            delegatedAgent = AgentType.PLANNER;
            delegationReason = "Personalized schedule generation & academic time management";
            content = "### 📅 Personalized Study Blueprint\n\n"
                    + "I have formulated an adaptive revision timetable for your goal:\n\n"
                    + "| Phase / Window | Focused Syllabus Sections | Dedicated Study Time | Techniques |\n"
                    + "| :--- | :--- | :--- | :--- |\n"
                    + "| **Day 1 - 3** | Fundamentals & Theorem Definitions | 2.5 hrs / day | Active Recall & Mind Maps |\n"
                    + "| **Day 4 - 7** | Complex Problem Sets & Systems | 3.0 hrs / day | Feynman Technique & Coding Drills |\n"
                    + "| **Day 8 - 10**| Timed Practice Assessments | 2.0 hrs / day | Full Mock Examination |\n"
                    + "| **Day 11** | Weak Area Flashcard Review | 1.5 hrs | Spaced Repetition Drill |\n\n"
                    + "**Next Step**: Open the **Study Planner** tab to view your interactive task checklist and launch the Pomodoro focus timer!";
        } else if (lower.contains("quiz") || lower.contains("test") || lower.contains("mcq") || lower.contains("question") || lower.contains("practice")) {
            delegatedAgent = AgentType.QUIZ;
            delegationReason = "Assessment generation, answer evaluation & knowledge retention";
            content = "### 🧠 Quick Knowledge Check (Quiz Agent)\n\n"
                    + "**Question 1: Active Recall Check**\n"
                    + "What is the primary advantage of $B^+$ Tree indices over standard Binary Search Trees in storage engines?\n"
                    + "- A) All leaf nodes are linked sequentially, optimizing high-throughput range scans with minimal disk I/O.\n"
                    + "- B) They strictly eliminate hash collisions in memory.\n"
                    + "- C) They require zero disk allocation.\n"
                    + "- D) They execute in $O(1)$ constant time.\n\n"
                    + "*Tip: Head over to the **Quiz Arena** tab to take the full interactive graded assessment!*";
        } else if ((documentId != null && !documentId.isBlank()) || lower.contains("pdf") || lower.contains("document") || lower.contains("notes") || lower.contains("syllabus") || lower.contains("summary")) {
            delegatedAgent = AgentType.RAG;
            delegationReason = "Vector similarity retrieval over uploaded study materials";
            content = pdfRagAgentService.answerFromDocument(documentId, message);
        } else if (lower.contains("recommend") || lower.contains("resource") || lower.contains("video") || lower.contains("book") || lower.contains("learn next")) {
            delegatedAgent = AgentType.RECOMMENDATION;
            delegationReason = "Resource discovery, textbooks & problem set curation";
            content = recommendationAgentService.generateRecommendations(message);
        } else if (lower.contains("progress") || lower.contains("analytics") || lower.contains("score") || lower.contains("weakness") || lower.contains("streak")) {
            delegatedAgent = AgentType.PROGRESS;
            delegationReason = "Performance tracking, mastery analytics & diagnostics";
            content = progressAgentService.generateProgressSummary("guest_student");
        } else {
            content = tutorAgentService.generateExplanation(message);
        }

        time = LocalDateTime.now().format(DateTimeFormatter.ofPattern("hh:mm a"));

        return Map.of(
                "agent", delegatedAgent.name(),
                "delegationReason", delegationReason,
                "content", content,
                "timestamp", time,
                "coordinatorNote", "Coordinator analyzed student prompt -> Routed to specialized " + delegatedAgent.name() + " Agent."
        );
    }
}
