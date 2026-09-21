package com.studymate.model;

import lombok.AllArgsConstructor;
import lombok.Builder;
import lombok.Data;
import lombok.NoArgsConstructor;
import org.springframework.data.annotation.Id;
import org.springframework.data.mongodb.core.mapping.Document;

import java.time.LocalDateTime;
import java.util.List;

@Data
@Builder
@NoArgsConstructor
@AllArgsConstructor
@Document(collection = "student_progress")
public class StudentProgress {

    @Id
    private String id;
    private String userId;
    private int streakDays;
    private int totalQuizzesTaken;
    private int averageScore;
    private double studyHoursCompleted;
    private List<SubjectMastery> subjectMastery;
    private List<ActivityLog> recentActivities;
    private LocalDateTime lastUpdated;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class SubjectMastery {
        private String subject;
        private int mastery;
        private List<String> weakTopics;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class ActivityLog {
        private Long id;
        private String type;
        private String title;
        private String score;
        private String agent;
        private String time;
    }
}
