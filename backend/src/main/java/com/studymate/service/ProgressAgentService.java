package com.studymate.service;

import com.studymate.model.StudentProgress;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;

@Service
public class ProgressAgentService {

    public StudentProgress getStudentProgress(String userId) {
        return StudentProgress.builder()
                .id("prog_" + userId)
                .userId(userId)
                .streakDays(6)
                .totalQuizzesTaken(14)
                .averageScore(84)
                .studyHoursCompleted(26.5)
                .subjectMastery(List.of(
                        StudentProgress.SubjectMastery.builder()
                                .subject("Data Structures & Algorithms")
                                .mastery(88)
                                .weakTopics(List.of("Red-Black Trees", "Dynamic Programming Memoization"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Operating Systems")
                                .mastery(74)
                                .weakTopics(List.of("Banker's Algorithm", "Page Replacement (Clock/LRU)"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Computer Networks")
                                .mastery(92)
                                .weakTopics(List.of("CIDR Subnetting"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Database Management Systems")
                                .mastery(81)
                                .weakTopics(List.of("B+ Tree Indexing", "Serializable Isolation"))
                                .build()
                ))
                .recentActivities(List.of(
                        StudentProgress.ActivityLog.builder().id(1L).type("quiz").title("OS Synchronization Quiz").score("80%").time("2 hours ago").build(),
                        StudentProgress.ActivityLog.builder().id(2L).type("chat").title("Tutor Session: Dijkstra Algorithm").agent("Tutor Agent").time("Yesterday").build(),
                        StudentProgress.ActivityLog.builder().id(3L).type("document").title("RAG Analysis: Lecture 8 Slides").agent("PDF/RAG Agent").time("2 days ago").build()
                ))
                .lastUpdated(LocalDateTime.now())
                .build();
    }

    public String generateProgressSummary(String userId) {
        return "### 📊 Student Diagnostic & Mastery Report\n\n"
                + "Here is your academic performance snapshot:\n"
                + "- **Top Mastery**: Computer Networks & Architecture (92% mastery)\n"
                + "- **Growth Priority**: Operating Systems Synchronization & Concurrency (74% mastery)\n"
                + "- **Consistency**: 6-day consecutive study streak 🔥\n"
                + "- **Targeted Recommendation**: Allocating 25 minutes to practice Banker's Algorithm questions will elevate your mastery score above 85%!";
    }
}
