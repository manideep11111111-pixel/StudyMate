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
@Document(collection = "study_plans")
public class StudyPlan {

    @Id
    private String id;
    private String userId;
    private String subject;
    private String examDate;
    private double availableHours;
    private String status; // ACTIVE, COMPLETED
    private List<PlanPhase> phases;
    private LocalDateTime createdAt;

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PlanPhase {
        private String phase;
        private String days;
        private String focus;
        private List<PlanTask> tasks;
    }

    @Data
    @Builder
    @NoArgsConstructor
    @AllArgsConstructor
    public static class PlanTask {
        private String id;
        private String title;
        private String duration;
        private boolean completed;
    }
}
