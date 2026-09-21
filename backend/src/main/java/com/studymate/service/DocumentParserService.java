package com.studymate.service;

import org.apache.pdfbox.pdmodel.PDDocument;
import org.apache.pdfbox.text.PDFTextStripper;
import org.springframework.stereotype.Service;
import org.springframework.web.multipart.MultipartFile;

import java.io.IOException;
import java.io.InputStream;
import java.nio.charset.StandardCharsets;
import java.util.ArrayList;
import java.util.Arrays;
import java.util.List;

@Service
public class DocumentParserService {

    public List<String> extractAndChunk(MultipartFile file, int wordsPerChunk) throws IOException {
        String content;
        String originalFilename = file.getOriginalFilename();

        if (originalFilename != null && originalFilename.toLowerCase().endsWith(".pdf")) {
            try (InputStream is = file.getInputStream(); PDDocument document = PDDocument.load(is)) {
                PDFTextStripper stripper = new PDFTextStripper();
                content = stripper.getText(document);
            }
        } else {
            content = new String(file.getBytes(), StandardCharsets.UTF_8);
        }

        return chunkText(content, wordsPerChunk);
    }

    public List<String> chunkText(String text, int wordsPerChunk) {
        if (text == null || text.trim().isEmpty()) {
            return List.of("Empty document content.");
        }

        String[] words = text.split("\\s+");
        List<String> chunks = new ArrayList<>();
        int overlap = Math.max(10, wordsPerChunk / 6);

        for (int i = 0; i < words.length; i += (wordsPerChunk - overlap)) {
            int end = Math.min(i + wordsPerChunk, words.length);
            String chunk = String.join(" ", Arrays.copyOfRange(words, i, end));
            if (!chunk.trim().isEmpty()) {
                chunks.add(chunk);
            }
            if (end >= words.length) break;
        }

        return chunks.isEmpty() ? List.of(text) : chunks;
    }
}
