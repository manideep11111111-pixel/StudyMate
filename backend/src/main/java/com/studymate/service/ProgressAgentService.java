package com.studymate.service;

import com.studymate.model.StudentProgress;
import com.studymate.repository.StudentProgressRepository;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.ArrayList;
import java.util.List;

@Service
public class ProgressAgentService {

    private final StudentProgressRepository progressRepository;

    public ProgressAgentService(StudentProgressRepository progressRepository) {
        this.progressRepository = progressRepository;
    }

    public StudentProgress getStudentProgress(String userId) {
        String resolvedUserId = (userId != null && !userId.isBlank()) ? userId : "usr_guest_demo";
        return progressRepository.findByUserId(resolvedUserId)
                .orElseGet(() -> progressRepository.save(createDefaultProgress(resolvedUserId)));
    }

    public StudentProgress recordActivity(
            String userId, String type, String title, String score, String agent, double durationMinutes) {
        StudentProgress progress = getStudentProgress(userId);
        List<StudentProgress.ActivityLog> activities = new ArrayList<>(
                progress.getRecentActivities() != null ? progress.getRecentActivities() : List.of()
        );

        activities.add(0, StudentProgress.ActivityLog.builder()
                .id(System.currentTimeMillis())
                .type(type != null ? type : "study")
                .title(title != null ? title : "Study Session")
                .score(score)
                .agent(agent)
                .time("Just now")
                .build());

        if (activities.size() > 10) {
            activities = activities.subList(0, 10);
        }

        if (durationMinutes > 0) {
            double updatedHours = Math.round((progress.getStudyHoursCompleted() + durationMinutes / 60.0) * 10.0) / 10.0;
            progress.setStudyHoursCompleted(updatedHours);
        }
        progress.setRecentActivities(activities);
        progress.setLastUpdated(LocalDateTime.now());
        return progressRepository.save(progress);
    }

    public StudentProgress recordQuizResult(String userId, String topic, int scorePct, int totalQuestions) {
        StudentProgress progress = getStudentProgress(userId);
        int prevCount = progress.getTotalQuizzesTaken();
        int newCount = prevCount + 1;
        int newAvg = Math.round(((float) (progress.getAverageScore() * prevCount + scorePct)) / newCount);

        progress.setTotalQuizzesTaken(newCount);
        progress.setAverageScore(newAvg);
        progressRepository.save(progress);

        return recordActivity(
                userId,
                "quiz",
                (topic != null ? topic : "Study") + " Quiz",
                scorePct + "%",
                "Quiz Agent",
                Math.max(5.0, totalQuestions * 2.0)
        );
    }

    public String generateProgressSummary(String userId) {
        StudentProgress p = getStudentProgress(userId);
        return "### 📊 Student Diagnostic & Mastery Report\n\n"
                + "Here is your persisted academic performance snapshot:\n"
                + "- **Quizzes Completed**: " + p.getTotalQuizzesTaken() + " (Average: " + p.getAverageScore() + "%)\n"
                + "- **Consistency**: " + p.getStreakDays() + "-day study streak 🔥\n"
                + "- **Focus Time Logged**: " + p.getStudyHoursCompleted() + "h";
    }

    private StudentProgress createDefaultProgress(String userId) {
        boolean isDemo = "usr_guest_demo".equals(userId) || "guest_student".equals(userId);
        return StudentProgress.builder()
                .id("prog_" + userId)
                .userId(userId)
                .streakDays(isDemo ? 6 : 1)
                .totalQuizzesTaken(isDemo ? 14 : 0)
                .averageScore(isDemo ? 84 : 0)
                .studyHoursCompleted(isDemo ? 26.5 : 0.0)
                .subjectMastery(List.of(
                        StudentProgress.SubjectMastery.builder()
                                .subject("Data Structures & Algorithms")
                                .mastery(isDemo ? 88 : 50)
                                .weakTopics(List.of("Red-Black Trees", "Dynamic Programming Memoization"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Operating Systems")
                                .mastery(isDemo ? 74 : 50)
                                .weakTopics(List.of("Banker's Algorithm", "Page Replacement (Clock/LRU)"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Computer Networks")
                                .mastery(isDemo ? 92 : 50)
                                .weakTopics(List.of("CIDR Subnetting"))
                                .build(),
                        StudentProgress.SubjectMastery.builder()
                                .subject("Database Management Systems")
                                .mastery(isDemo ? 81 : 50)
                                .weakTopics(List.of("B+ Tree Indexing", "Serializable Isolation"))
                                .build()
                ))
                .recentActivities(isDemo ? List.of(
                        StudentProgress.ActivityLog.builder().id(1L).type("quiz").title("OS Synchronization Quiz").score("80%").time("2 hours ago").build(),
                        StudentProgress.ActivityLog.builder().id(2L).type("chat").title("Tutor Session: Dijkstra Algorithm").agent("Tutor Agent").time("Yesterday").build(),
                        StudentProgress.ActivityLog.builder().id(3L).type("document").title("RAG Analysis: Lecture 8 Slides").agent("PDF/RAG Agent").time("2 days ago").build()
                ) : List.of())
                .lastUpdated(LocalDateTime.now())
                .build();
    }
}
