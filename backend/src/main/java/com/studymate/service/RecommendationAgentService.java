package com.studymate.service;

import org.springframework.stereotype.Service;

@Service
public class RecommendationAgentService {

    public String generateRecommendations(String topicOrContext) {
        return "### 🎯 Curated Learning Recommendations\n\n"
                + "Based on your academic trajectory and query context (**" + topicOrContext + "**):\n\n"
                + "1. **Interactive Visualization**:\n"
                + "   - *Algorithm & Systems Visualizer*: Trace memory state machines and instruction pipelines step-by-step.\n"
                + "2. **Recommended Academic Literature**:\n"
                + "   - *Operating Systems: Three Easy Pieces (OSTEP)* by Remzi & Andrea Arpaci-Dusseau.\n"
                + "   - *Introduction to Algorithms (CLRS)* - Chapters on Graph Algorithms & Dynamic Programming.\n"
                + "3. **Targeted Practice Problem Set**:\n"
                + "   - Implement producer-consumer thread queue with condition variables.\n"
                + "   - Trace Banker's Safe State Algorithm on a matrix of 5 processes and 3 resources.";
    }
}
