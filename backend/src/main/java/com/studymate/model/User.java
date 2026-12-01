package com.studymate.model;

import com.fasterxml.jackson.annotation.JsonIgnore;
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
@Document(collection = "users")
public class User {

    @Id
    private String id;
    private String email;
    private String name;
    @JsonIgnore
    private String passwordHash;
    private List<String> enrolledCourses;
    private String targetExam;
    private String role;
    private String initials;
    private String avatarBg;
    private LocalDateTime createdAt;
}
