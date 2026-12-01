package com.studymate.controller;

import com.studymate.model.StudyPlan;
import com.studymate.repository.StudyPlanRepository;
import com.studymate.service.JwtService;
import com.studymate.service.ProgressAgentService;
import com.studymate.service.StudyPlannerAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;
import java.util.Optional;

@RestController
@RequestMapping("/api/plans")
@CrossOrigin(origins = "*")
public class StudyPlanController {

    private final StudyPlannerAgentService plannerAgentService;
    private final StudyPlanRepository studyPlanRepository;
    private final ProgressAgentService progressAgentService;
    private final JwtService jwtService;

    public StudyPlanController(
            StudyPlannerAgentService plannerAgentService,
            StudyPlanRepository studyPlanRepository,
            ProgressAgentService progressAgentService,
            JwtService jwtService) {
        this.plannerAgentService = plannerAgentService;
        this.studyPlanRepository = studyPlanRepository;
        this.progressAgentService = progressAgentService;
        this.jwtService = jwtService;
    }

    @PostMapping("/generate")
    public ResponseEntity<StudyPlan> generatePlan(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        String subject = (String) request.getOrDefault("subject", "Computer Science Core");
        String examDate = (String) request.getOrDefault("examDate", "In 14 Days");
        double hours = Double.parseDouble(String.valueOf(request.getOrDefault("availableHours", 3.0)));
        String topics = (String) request.getOrDefault("topics", "");

        StudyPlan plan = plannerAgentService.createStudyPlan(resolvedUserId, subject, examDate, hours, topics);
        StudyPlan saved = studyPlanRepository.save(plan);
        progressAgentService.recordActivity(
                resolvedUserId,
                "plan",
                "Generated Study Plan: " + saved.getSubject(),
                null,
                "Planner Agent",
                0
        );
        return ResponseEntity.ok(saved);
    }

    @GetMapping("/latest")
    public ResponseEntity<StudyPlan> getLatestPlan(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        return studyPlanRepository.findTopByUserIdOrderByCreatedAtDesc(resolvedUserId)
                .map(ResponseEntity::ok)
                .orElseGet(() -> ResponseEntity.notFound().build());
    }

    @PatchMapping("/{id}/tasks")
    public ResponseEntity<StudyPlan> toggleTask(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        String taskId = String.valueOf(request.getOrDefault("taskId", ""));
        boolean completed = Boolean.parseBoolean(String.valueOf(request.getOrDefault("completed", false)));

        Optional<StudyPlan> existingOpt = studyPlanRepository.findById(id);
        if (existingOpt.isEmpty()) {
            return ResponseEntity.notFound().build();
        }

        StudyPlan plan = existingOpt.get();
        if (plan.getPhases() != null) {
            for (StudyPlan.PlanPhase phase : plan.getPhases()) {
                if (phase.getTasks() != null) {
                    for (StudyPlan.PlanTask task : phase.getTasks()) {
                        if (taskId.equals(task.getId())) {
                            task.setCompleted(completed);
                        }
                    }
                }
            }
        }
        StudyPlan saved = studyPlanRepository.save(plan);
        if (completed) {
            progressAgentService.recordActivity(
                    resolvedUserId,
                    "plan",
                    "Completed Task in " + saved.getSubject(),
                    null,
                    "Planner Agent",
                    30
            );
        }
        return ResponseEntity.ok(saved);
    }
}
