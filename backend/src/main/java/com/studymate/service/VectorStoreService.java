package com.studymate.service;

import org.springframework.stereotype.Service;

import java.util.*;
import java.util.concurrent.ConcurrentHashMap;
import java.util.stream.Collectors;

@Service
public class VectorStoreService {

    // In-memory vector store mapping document ID to list of text chunks
    private final Map<String, List<String>> documentChunks = new ConcurrentHashMap<>();

    public void indexDocument(String documentId, List<String> chunks) {
        documentChunks.put(documentId, chunks);
    }

    public void removeDocument(String documentId) {
        documentChunks.remove(documentId);
    }

    /**
     * Performs cosine/term similarity search across stored chunks for a query
     */
    public List<String> searchSimilarChunks(String documentId, String query, int topK) {
        List<String> chunks = documentId != null ? documentChunks.get(documentId) : null;
        if (chunks == null || chunks.isEmpty()) {
            return Collections.emptyList();
        }

        Set<String> queryTerms = extractTerms(query);
        if (queryTerms.isEmpty()) {
            return chunks.stream().limit(topK).collect(Collectors.toList());
        }

        // Score chunks using term overlap / cosine score
        List<Map.Entry<String, Double>> scoredChunks = new ArrayList<>();
        for (String chunk : chunks) {
            Set<String> chunkTerms = extractTerms(chunk);
            long matches = chunkTerms.stream().filter(queryTerms::contains).count();
            double score = chunkTerms.isEmpty() ? 0.0 : (double) matches / Math.sqrt(chunkTerms.size() * queryTerms.size());
            scoredChunks.add(new AbstractMap.SimpleEntry<>(chunk, score));
        }

        scoredChunks.sort((a, b) -> Double.compare(b.getValue(), a.getValue()));

        return scoredChunks.stream()
                .filter(e -> e.getValue() > 0.05)
                .limit(topK)
                .map(Map.Entry::getKey)
                .collect(Collectors.toList());
    }

    private Set<String> extractTerms(String text) {
        return Arrays.stream(text.toLowerCase().split("[^a-zA-Z0-9]+"))
                .filter(w -> w.length() > 2)
                .collect(Collectors.toSet());
    }
}
