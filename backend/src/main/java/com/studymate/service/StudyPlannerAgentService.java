package com.studymate.service;

import com.studymate.model.StudyPlan;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.Arrays;
import java.util.List;
import java.util.UUID;

@Service
public class StudyPlannerAgentService {

    public StudyPlan createStudyPlan(String userId, String subject, String examDate, double availableHours, String rawTopics) {
        String[] topics = (rawTopics != null && !rawTopics.isBlank())
                ? rawTopics.split(",")
                : new String[]{"Core Fundamentals", "Applied Problem Solving", "Mock Assessments"};

        StudyPlan.PlanPhase phase1 = StudyPlan.PlanPhase.builder()
                .phase("Phase 1: Knowledge Ingestion & Active Recall")
                .days("Days 1 - 4")
                .focus(topics[0].trim())
                .tasks(List.of(
                        StudyPlan.PlanTask.builder().id("t1").title("Read syllabus slides and formulate chapter summary").duration("60 min").completed(true).build(),
                        StudyPlan.PlanTask.builder().id("t2").title("Synthesize flashcards and mathematical proofs").duration("45 min").completed(false).build(),
                        StudyPlan.PlanTask.builder().id("t3").title("Ask Tutor Agent to explain difficult edge cases").duration("30 min").completed(false).build()
                ))
                .build();

        StudyPlan.PlanPhase phase2 = StudyPlan.PlanPhase.builder()
                .phase("Phase 2: Deep Problem Drills & Synthesis")
                .days("Days 5 - 9")
                .focus(topics.length > 1 ? topics[1].trim() : "Advanced Practice")
                .tasks(List.of(
                        StudyPlan.PlanTask.builder().id("t4").title("Solve 15 past examination exercises").duration("90 min").completed(false).build(),
                        StudyPlan.PlanTask.builder().id("t5").title("Implement sample prototypes or trace algorithm runs").duration("45 min").completed(false).build(),
                        StudyPlan.PlanTask.builder().id("t6").title("Execute 5-question Quiz Agent assessment").duration("25 min").completed(false).build()
                ))
                .build();

        StudyPlan.PlanPhase phase3 = StudyPlan.PlanPhase.builder()
                .phase("Phase 3: High-Yield Mock Exam & Weak Topic Patching")
                .days("Days 10 - 14")
                .focus("Timed Mock Simulation")
                .tasks(List.of(
                        StudyPlan.PlanTask.builder().id("t7").title("Full timed simulated exam under test conditions").duration("120 min").completed(false).build(),
                        StudyPlan.PlanTask.builder().id("t8").title("Review Progress Dashboard to review weakest competencies").duration("40 min").completed(false).build(),
                        StudyPlan.PlanTask.builder().id("t9").title("Restful mental walkthrough and exam-day prep").duration("20 min").completed(false).build()
                ))
                .build();

        return StudyPlan.builder()
                .id("plan_" + UUID.randomUUID())
                .userId(userId != null ? userId : "guest_student")
                .subject(subject != null ? subject : "Computer Science Core")
                .examDate(examDate != null ? examDate : "In 14 Days")
                .availableHours(availableHours > 0 ? availableHours : 3.0)
                .status("ACTIVE")
                .phases(List.of(phase1, phase2, phase3))
                .createdAt(LocalDateTime.now())
                .build();
    }
}
