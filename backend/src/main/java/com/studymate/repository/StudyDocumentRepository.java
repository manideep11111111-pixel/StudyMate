package com.studymate.repository;

import com.studymate.model.StudyDocument;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;

@Repository
public interface StudyDocumentRepository extends MongoRepository<StudyDocument, String> {
    List<StudyDocument> findByUserIdOrderByUploadedAtDesc(String userId);
}
