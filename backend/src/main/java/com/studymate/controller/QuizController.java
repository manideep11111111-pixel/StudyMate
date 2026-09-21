package com.studymate.controller;

import com.studymate.model.Quiz;
import com.studymate.service.QuizAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.Map;

@RestController
@RequestMapping("/api/quizzes")
@CrossOrigin(origins = "*")
public class QuizController {

    private final QuizAgentService quizAgentService;

    public QuizController(QuizAgentService quizAgentService) {
        this.quizAgentService = quizAgentService;
    }

    @PostMapping("/generate")
    public ResponseEntity<Quiz> generateQuiz(@RequestBody Map<String, Object> request) {
        String topic = (String) request.getOrDefault("topic", "Computer Science");
        int count = Integer.parseInt(String.valueOf(request.getOrDefault("numQuestions", 5)));
        String difficulty = (String) request.getOrDefault("difficulty", "medium");

        Quiz quiz = quizAgentService.generateQuiz("guest_student", topic, count, difficulty);
        return ResponseEntity.ok(quiz);
    }
}
