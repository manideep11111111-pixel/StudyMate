package com.studymate.controller;

import com.studymate.model.Quiz;
import com.studymate.repository.QuizRepository;
import com.studymate.service.JwtService;
import com.studymate.service.ProgressAgentService;
import com.studymate.service.QuizAgentService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;

import java.util.List;
import java.util.Map;

@RestController
@RequestMapping("/api/quizzes")
@CrossOrigin(origins = "*")
public class QuizController {

    private final QuizAgentService quizAgentService;
    private final QuizRepository quizRepository;
    private final ProgressAgentService progressAgentService;
    private final JwtService jwtService;

    public QuizController(
            QuizAgentService quizAgentService,
            QuizRepository quizRepository,
            ProgressAgentService progressAgentService,
            JwtService jwtService) {
        this.quizAgentService = quizAgentService;
        this.quizRepository = quizRepository;
        this.progressAgentService = progressAgentService;
        this.jwtService = jwtService;
    }

    @PostMapping("/generate")
    public ResponseEntity<Quiz> generateQuiz(
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        String topic = (String) request.getOrDefault("topic", "Computer Science");
        int count = Integer.parseInt(String.valueOf(request.getOrDefault("numQuestions", 5)));
        String difficulty = (String) request.getOrDefault("difficulty", "medium");

        Quiz quiz = quizAgentService.generateQuiz(resolvedUserId, topic, count, difficulty);
        return ResponseEntity.ok(quizRepository.save(quiz));
    }

    @GetMapping
    public ResponseEntity<List<Quiz>> getQuizzes(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        return ResponseEntity.ok(quizRepository.findByUserIdOrderByCreatedAtDesc(resolvedUserId));
    }

    @PostMapping("/{id}/submit")
    public ResponseEntity<Quiz> submitQuiz(
            @PathVariable String id,
            @RequestHeader(value = "Authorization", required = false) String authorization,
            @RequestBody Map<String, Object> request) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        int studentScore = Integer.parseInt(String.valueOf(request.getOrDefault("studentScore", 0)));
        int totalCount = Integer.parseInt(String.valueOf(request.getOrDefault("totalCount", 5)));
        String topic = (String) request.getOrDefault("topic", "Study Quiz");

        Quiz quiz = quizRepository.findById(id).orElse(Quiz.builder()
                .id(id)
                .userId(resolvedUserId)
                .topic(topic)
                .build());
        quiz.setStudentScore(studentScore);
        Quiz saved = quizRepository.save(quiz);

        progressAgentService.recordQuizResult(resolvedUserId, saved.getTopic(), studentScore, totalCount);
        return ResponseEntity.ok(saved);
    }
}
