package com.studymate.controller;

import com.studymate.model.StudentProgress;
import com.studymate.service.JwtService;
import com.studymate.service.ProgressAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/progress")
@CrossOrigin(origins = "*")
public class ProgressController {

    private final ProgressAgentService progressAgentService;
    private final JwtService jwtService;

    public ProgressController(ProgressAgentService progressAgentService, JwtService jwtService) {
        this.progressAgentService = progressAgentService;
        this.jwtService = jwtService;
    }

    @GetMapping
    public ResponseEntity<StudentProgress> getProgress(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        return ResponseEntity.ok(progressAgentService.getStudentProgress(resolvedUserId));
    }

    @PostMapping("/activity")
    public ResponseEntity<StudentProgress> logActivity(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        String type = (String) request.getOrDefault("type", "pomodoro");
        String title = (String) request.getOrDefault("title", "Focus Study Session");
        String score = (String) request.get("score");
        String agent = (String) request.get("agent");
        double durationMinutes = Double.parseDouble(String.valueOf(request.getOrDefault("durationMinutes", 0)));

        return ResponseEntity.ok(
                progressAgentService.recordActivity(resolvedUserId, type, title, score, agent, durationMinutes)
        );
    }
}
