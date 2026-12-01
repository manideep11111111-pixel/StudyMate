package com.studymate.controller;

import com.studymate.model.AgentType;
import com.studymate.model.ChatMessage;
import com.studymate.repository.ChatMessageRepository;
import com.studymate.service.CoordinatorAgentService;
import com.studymate.service.JwtService;
import com.studymate.service.ProgressAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.time.LocalDateTime;
import java.time.format.DateTimeFormatter;
import java.util.*;

@RestController
@RequestMapping("/api/coordinator")
@CrossOrigin(origins = "*")
public class CoordinatorController {

    private final CoordinatorAgentService coordinatorAgentService;
    private final ChatMessageRepository chatMessageRepository;
    private final ProgressAgentService progressAgentService;
    private final JwtService jwtService;

    public CoordinatorController(
            CoordinatorAgentService coordinatorAgentService,
            ChatMessageRepository chatMessageRepository,
            ProgressAgentService progressAgentService,
            JwtService jwtService) {
        this.coordinatorAgentService = coordinatorAgentService;
        this.chatMessageRepository = chatMessageRepository;
        this.progressAgentService = progressAgentService;
        this.jwtService = jwtService;
    }

    @GetMapping("/history")
    public ResponseEntity<List<Map<String, Object>>> getHistory(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = resolveUserId(authorization);
        List<ChatMessage> messages = chatMessageRepository.findByUserIdOrderByTimestampAsc(resolvedUserId);
        DateTimeFormatter fmt = DateTimeFormatter.ofPattern("hh:mm a");

        List<Map<String, Object>> result = new ArrayList<>();
        for (ChatMessage m : messages) {
            Map<String, Object> item = new LinkedHashMap<>();
            item.put("id", m.getId());
            item.put("role", m.getRole());
            item.put("agent", m.getAgent() != null ? m.getAgent().name() : "COORDINATOR");
            item.put("delegatedTo", m.getDelegatedTo() != null ? m.getDelegatedTo().name() : null);
            item.put("delegationReason", m.getDelegationReason());
            item.put("content", m.getContent());
            item.put("documentId", m.getDocumentId());
            item.put("timestamp", m.getTimestamp() != null ? m.getTimestamp().format(fmt) : "");
            result.add(item);
        }
        return ResponseEntity.ok(result);
    }

    @DeleteMapping("/history")
    public ResponseEntity<Map<String, Object>> clearHistory(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = resolveUserId(authorization);
        List<ChatMessage> messages = chatMessageRepository.findByUserIdOrderByTimestampAsc(resolvedUserId);
        chatMessageRepository.deleteAll(messages);
        return ResponseEntity.ok(Map.of("status", "cleared", "deletedCount", messages.size()));
    }

    @PostMapping("/chat")
    public ResponseEntity<Map<String, Object>> chat(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = resolveUserId(authorization);
        String message = (String) request.getOrDefault("message", "");
        String documentId = (String) request.get("documentId");

        chatMessageRepository.save(ChatMessage.builder()
                .id("msg_" + UUID.randomUUID())
                .userId(resolvedUserId)
                .role("user")
                .content(message)
                .documentId(documentId)
                .timestamp(LocalDateTime.now())
                .build());

        Map<String, Object> response = coordinatorAgentService.processStudentRequest(message, documentId);
        String agentName = String.valueOf(response.getOrDefault("agent", "TUTOR"));
        AgentType delegated = AgentType.TUTOR;
        try {
            delegated = AgentType.valueOf(agentName);
        } catch (IllegalArgumentException ignored) {
        }

        chatMessageRepository.save(ChatMessage.builder()
                .id("msg_" + UUID.randomUUID())
                .userId(resolvedUserId)
                .role("assistant")
                .agent(AgentType.COORDINATOR)
                .delegatedTo(delegated)
                .delegationReason(String.valueOf(response.getOrDefault("delegationReason", "")))
                .content(String.valueOf(response.getOrDefault("content", "")))
                .documentId(documentId)
                .timestamp(LocalDateTime.now())
                .build());

        progressAgentService.recordActivity(
                resolvedUserId,
                "chat",
                delegated.name() + " Session: " + (message.length() > 40 ? message.substring(0, 40) : message),
                null,
                delegated.name() + " Agent",
                5.0
        );

        return ResponseEntity.ok(response);
    }

    private String resolveUserId(String authorization) {
        return jwtService.requireUserId(authorization);
    }
}
