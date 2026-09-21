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
@Document(collection = "chat_messages")
public class ChatMessage {

    @Id
    private String id;
    private String userId;
    private String role; // "user" or "assistant"
    private AgentType agent;
    private AgentType delegatedTo;
    private String delegationReason;
    private String content;
    private String documentId;
    private List<String> citations;
    private LocalDateTime timestamp;
}
