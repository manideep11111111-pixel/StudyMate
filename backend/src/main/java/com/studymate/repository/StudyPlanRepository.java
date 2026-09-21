package com.studymate.repository;

import com.studymate.model.StudyPlan;
import org.springframework.data.mongodb.repository.MongoRepository;
import org.springframework.stereotype.Repository;

import java.util.List;
import java.util.Optional;

@Repository
public interface StudyPlanRepository extends MongoRepository<StudyPlan, String> {
    List<StudyPlan> findByUserId(String userId);
    Optional<StudyPlan> findTopByUserIdOrderByCreatedAtDesc(String userId);
}
