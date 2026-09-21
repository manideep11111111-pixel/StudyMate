package com.studymate.controller;

import com.studymate.service.CoordinatorAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/coordinator")
@CrossOrigin(origins = "*")
public class CoordinatorController {

    private final CoordinatorAgentService coordinatorAgentService;

    public CoordinatorController(CoordinatorAgentService coordinatorAgentService) {
        this.coordinatorAgentService = coordinatorAgentService;
    }

    @PostMapping("/chat")
    public ResponseEntity<Map<String, Object>> chat(@RequestBody Map<String, Object> request) {
        String message = (String) request.getOrDefault("message", "");
        String documentId = (String) request.get("documentId");

        Map<String, Object> response = coordinatorAgentService.processStudentRequest(message, documentId);
        return ResponseEntity.ok(response);
    }
}
