package com.studymate.service;

import com.studymate.model.Quiz;
import org.springframework.stereotype.Service;

import java.time.LocalDateTime;
import java.util.List;
import java.util.UUID;

@Service
public class QuizAgentService {

    public Quiz generateQuiz(String userId, String topic, int numQuestions, String difficulty) {
        String safeTopic = (topic != null && !topic.isBlank()) ? topic : "Computer Science & Engineering";

        List<Quiz.Question> questions = List.of(
                Quiz.Question.builder()
                        .id(1)
                        .question("In " + safeTopic + ", what is the fundamental property of a Deterministic Finite Automaton (DFA)?")
                        .options(List.of(
                                "It permits epsilon (empty string) transitions between arbitrary states",
                                "For each state and input symbol, there is exactly one unique transition",
                                "It operates non-deterministically using unbounded parallel threads",
                                "It requires an auxiliary infinite LIFO stack for tracking memory"
                        ))
                        .correctAnswer(1)
                        .explanation("A DFA requires exactly one deterministic transition for every state-symbol pair with no empty string transitions.")
                        .build(),

                Quiz.Question.builder()
                        .id(2)
                        .question("Which algorithm guarantees an optimal asymptotic worst-case time complexity of O(N log N)?")
                        .options(List.of(
                                "Quick Sort (with naive pivot selection)",
                                "Merge Sort",
                                "Bubble Sort",
                                "Selection Sort"
                        ))
                        .correctAnswer(1)
                        .explanation("Merge Sort consistently halves the problem space and merges in linear time, guaranteeing O(N log N) worst-case.")
                        .build(),

                Quiz.Question.builder()
                        .id(3)
                        .question("What does the 'I' represent in the ACID guarantees of database transactions?")
                        .options(List.of(
                                "Immediate Consistency across all replica nodes",
                                "Isolation (concurrent executions produce results equivalent to serial execution)",
                                "Indexing efficiency on primary keys",
                                "Immutable audit logging"
                        ))
                        .correctAnswer(1)
                        .explanation("Isolation ensures that concurrently executing transactions cannot observe each other's uncommitted intermediate states.")
                        .build(),

                Quiz.Question.builder()
                        .id(4)
                        .question("What is the primary role of the Translation Lookaside Buffer (TLB)?")
                        .options(List.of(
                                "A high-speed hardware cache for virtual-to-physical address translations",
                                "An OS print spooler for buffering outgoing device I/O",
                                "A cryptographic accelerator for TLS handshake packets",
                                "A database transaction redo log buffer"
                        ))
                        .correctAnswer(0)
                        .explanation("The TLB caches recent virtual page to physical page frame translations, avoiding expensive page table traversals.")
                        .build(),

                Quiz.Question.builder()
                        .id(5)
                        .question("Which transport-layer protocol provides reliable, connection-oriented byte streaming?")
                        .options(List.of(
                                "UDP (User Datagram Protocol)",
                                "IP (Internet Protocol)",
                                "TCP (Transmission Control Protocol)",
                                "ARP (Address Resolution Protocol)"
                        ))
                        .correctAnswer(2)
                        .explanation("TCP guarantees ordered, error-checked, flow-controlled delivery of streams between applications.")
                        .build()
        );

        return Quiz.builder()
                .id("quiz_" + UUID.randomUUID())
                .userId(userId != null ? userId : "guest_student")
                .topic(safeTopic)
                .difficulty(difficulty != null ? difficulty : "medium")
                .questions(questions.subList(0, Math.min(numQuestions, questions.size())))
                .studentScore(null)
                .createdAt(LocalDateTime.now())
                .build();
    }
}
