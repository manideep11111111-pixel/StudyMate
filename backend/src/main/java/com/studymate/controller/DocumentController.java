package com.studymate.controller;

import com.studymate.model.StudyDocument;
import com.studymate.service.DocumentParserService;
import com.studymate.service.VectorStoreService;
import org.springframework.http.ResponseEntity;
import org.springframework.web.bind.annotation.*;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.time.LocalDateTime;
import java.util.*;
import java.util.concurrent.ConcurrentHashMap;

@RestController
@RequestMapping("/api/documents")
@CrossOrigin(origins = "*")
public class DocumentController {

    private final DocumentParserService parserService;
    private final VectorStoreService vectorStoreService;
    private final Map<String, StudyDocument> documentStore = new ConcurrentHashMap<>();

    public DocumentController(DocumentParserService parserService, VectorStoreService vectorStoreService) {
        this.parserService = parserService;
        this.vectorStoreService = vectorStoreService;
    }

    @PostMapping("/upload")
    public ResponseEntity<StudyDocument> uploadDocument(@RequestParam("file") MultipartFile file) throws IOException {
        String docId = "doc_" + UUID.randomUUID();
        List<String> chunks = parserService.extractAndChunk(file, 120);

        // Store into Vector Index
        vectorStoreService.indexDocument(docId, chunks);

        StudyDocument doc = StudyDocument.builder()
                .id(docId)
                .userId("guest_student")
                .name(file.getOriginalFilename())
                .size(String.format("%.1f KB", file.getSize() / 1024.0))
                .chunksCount(chunks.size())
                .chunks(chunks)
                .uploadedAt(LocalDateTime.now())
                .build();

        documentStore.put(docId, doc);
        return ResponseEntity.ok(doc);
    }

    @GetMapping
    public ResponseEntity<List<StudyDocument>> getDocuments() {
        return ResponseEntity.ok(new ArrayList<>(documentStore.values()));
    }

    @DeleteMapping("/{id}")
    public ResponseEntity<Void> deleteDocument(@PathVariable String id) {
        documentStore.remove(id);
        vectorStoreService.removeDocument(id);
        return ResponseEntity.noContent().build();
    }
}
