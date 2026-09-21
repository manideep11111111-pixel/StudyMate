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
@Document(collection = "documents")
public class StudyDocument {

    @Id
    private String id;
    private String userId;
    private String name;
    private String size;
    private int chunksCount;
    private List<String> chunks;
    private LocalDateTime uploadedAt;
}
