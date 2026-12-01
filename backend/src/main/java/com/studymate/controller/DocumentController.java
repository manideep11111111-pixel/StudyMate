package com.studymate.controller;

import com.studymate.model.StudyDocument;
import com.studymate.repository.StudyDocumentRepository;
import com.studymate.service.DocumentParserService;
import com.studymate.service.JwtService;
import com.studymate.service.ProgressAgentService;
import com.studymate.service.VectorStoreService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.*;

@RestController
@RequestMapping("/api/documents")
@CrossOrigin(origins = "*")
public class DocumentController {

    private final DocumentParserService parserService;
    private final VectorStoreService vectorStoreService;
    private final StudyDocumentRepository documentRepository;
    private final ProgressAgentService progressAgentService;
    private final JwtService jwtService;

    public DocumentController(
            DocumentParserService parserService,
            VectorStoreService vectorStoreService,
            StudyDocumentRepository documentRepository,
            ProgressAgentService progressAgentService,
            JwtService jwtService) {
        this.parserService = parserService;
        this.vectorStoreService = vectorStoreService;
        this.documentRepository = documentRepository;
        this.progressAgentService = progressAgentService;
        this.jwtService = jwtService;
    }

    @PostMapping("/upload")
    public ResponseEntity<StudyDocument> uploadDocument(
            @RequestParam("file") MultipartFile file,
            @RequestHeader(value = "Authorization", required = false) String authorization) throws IOException {
        String resolvedUserId = jwtService.requireUserId(authorization);
        String docId = "doc_" + UUID.randomUUID();
        List<String> chunks = parserService.extractAndChunk(file, 120);

        vectorStoreService.indexDocument(docId, chunks);

        StudyDocument doc = StudyDocument.builder()
                .id(docId)
                .userId(resolvedUserId)
                .name(file.getOriginalFilename())
                .size(String.format("%.1f KB", file.getSize() / 1024.0))
                .chunksCount(chunks.size())
                .chunks(chunks)
                .uploadedAt(LocalDateTime.now())
                .build();

        StudyDocument saved = documentRepository.save(doc);
        progressAgentService.recordActivity(
                resolvedUserId,
                "document",
                "Indexed Document: " + saved.getName(),
                null,
                "PDF/RAG Agent",
                0
        );
        return ResponseEntity.ok(saved);
    }

    @GetMapping
    public ResponseEntity<List<StudyDocument>> getDocuments(
            @RequestHeader(value = "Authorization", required = false) String authorization) {
        String resolvedUserId = jwtService.requireUserId(authorization);
        List<StudyDocument> docs = documentRepository.findByUserIdOrderByUploadedAtDesc(resolvedUserId);
        for (StudyDocument doc : docs) {
            if (doc.getChunks() != null) {
                vectorStoreService.indexDocument(doc.getId(), doc.getChunks());
            }
        }
        return ResponseEntity.ok(docs);
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDocument(@PathVariable String id) {
        documentRepository.deleteById(id);
        vectorStoreService.removeDocument(id);
        return ResponseEntity.noContent().build();
    }
}
