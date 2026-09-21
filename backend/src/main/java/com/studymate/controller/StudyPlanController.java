package com.studymate.controller;

import com.studymate.model.StudyPlan;
import com.studymate.service.StudyPlannerAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/plans")
@CrossOrigin(origins = "*")
public class StudyPlanController {

    private final StudyPlannerAgentService plannerAgentService;

    public StudyPlanController(StudyPlannerAgentService plannerAgentService) {
        this.plannerAgentService = plannerAgentService;
    }

    @PostMapping("/generate")
    public ResponseEntity<StudyPlan> generatePlan(@RequestBody Map<String, Object> request) {
        String subject = (String) request.getOrDefault("subject", "Computer Science Core");
        String examDate = (String) request.getOrDefault("examDate", "In 14 Days");
        double hours = Double.parseDouble(String.valueOf(request.getOrDefault("availableHours", 3.0)));
        String topics = (String) request.getOrDefault("topics", "");

        StudyPlan plan = plannerAgentService.createStudyPlan("guest_student", subject, examDate, hours, topics);
        return ResponseEntity.ok(plan);
    }
}
