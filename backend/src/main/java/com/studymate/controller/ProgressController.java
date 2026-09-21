package com.studymate.controller;

import com.studymate.model.StudentProgress;
import com.studymate.service.ProgressAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

@RestController
@RequestMapping("/api/progress")
@CrossOrigin(origins = "*")
public class ProgressController {

    private final ProgressAgentService progressAgentService;

    public ProgressController(ProgressAgentService progressAgentService) {
        this.progressAgentService = progressAgentService;
    }

    @GetMapping
    public ResponseEntity<StudentProgress> getProgress() {
        StudentProgress progress = progressAgentService.getStudentProgress("guest_student");
        return ResponseEntity.ok(progress);
    }
}
