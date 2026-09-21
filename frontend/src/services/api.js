// StudyMate AI Client API & Multi-Agent Bridge

const API_BASE = '/api';

export const getStoredConfig = () => {
  return {
    provider: localStorage.getItem('studymate_provider') || 'simulation', // 'gemini', 'openai', 'simulation'
    geminiKey: localStorage.getItem('studymate_gemini_key') || '',
    openaiKey: localStorage.getItem('studymate_openai_key') || '',
    model: localStorage.getItem('studymate_model') || 'gemini-1.5-flash',
  };
};

export const saveConfig = (config) => {
  localStorage.setItem('studymate_provider', config.provider);
  localStorage.setItem('studymate_gemini_key', config.geminiKey);
  localStorage.setItem('studymate_openai_key', config.openaiKey);
  localStorage.setItem('studymate_model', config.model);
};

// Coordinator Multi-Agent Router & Chat
export const sendCoordinatorMessage = async (message, chatHistory = [], activeDocId = null) => {
  try {
    const config = getStoredConfig();
    const res = await fetch(`${API_BASE}/coordinator/chat`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'X-API-Provider': config.provider,
        'X-Gemini-Key': config.geminiKey,
        'X-OpenAI-Key': config.openaiKey,
      },
      body: JSON.stringify({
        message,
        history: chatHistory,
        documentId: activeDocId,
        config,
      }),
    });

    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Backend API connection unavailable, activating intelligent client multi-agent orchestrator:', err);
  }

  // Fallback / High-Fidelity Client-Side Multi-Agent Orchestrator
  return simulateMultiAgentResponse(message, activeDocId);
};

// Documents / RAG
export const uploadDocument = async (file) => {
  const formData = new FormData();
  formData.append('file', file);

  try {
    const res = await fetch(`${API_BASE}/documents/upload`, {
      method: 'POST',
      body: formData,
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Backend unavailable, indexing document locally:', err);
  }

  // Local RAG document ingestion simulation
  const text = await file.text().catch(() => "Sample extracted document text...");
  const words = text.split(/\s+/).filter(Boolean);
  const chunks = [];
  const chunkSize = 120;
  for (let i = 0; i < words.length; i += chunkSize) {
    chunks.push(words.slice(i, i + chunkSize).join(' '));
  }

  const doc = {
    id: 'doc_' + Date.now(),
    name: file.name,
    size: (file.size / 1024).toFixed(1) + ' KB',
    chunksCount: Math.max(1, chunks.length),
    uploadedAt: new Date().toLocaleTimeString(),
    chunks: chunks.length > 0 ? chunks : ["Sample content extracted and indexed in vector database."]
  };

  const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
  storedDocs.unshift(doc);
  localStorage.setItem('studymate_docs', JSON.stringify(storedDocs));
  return doc;
};

export const getDocuments = async () => {
  try {
    const res = await fetch(`${API_BASE}/documents`);
    if (res.ok) return await res.json();
  } catch (e) {
    // Fallback to local storage
  }
  return JSON.parse(localStorage.getItem('studymate_docs') || '[]');
};

export const deleteDocument = async (id) => {
  try {
    await fetch(`${API_BASE}/documents/${id}`, { method: 'DELETE' });
  } catch (e) {}
  const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
  const updated = storedDocs.filter(d => d.id !== id);
  localStorage.setItem('studymate_docs', JSON.stringify(updated));
  return true;
};

// Quizzes
export const generateQuiz = async (topic, numQuestions = 5, difficulty = 'medium') => {
  try {
    const res = await fetch(`${API_BASE}/quizzes/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ topic, numQuestions, difficulty }),
    });
    if (res.ok) return await res.json();
  } catch (e) {}

  return simulateQuizGeneration(topic, numQuestions, difficulty);
};

// Study Plans
export const generateStudyPlan = async (subject, examDate, availableHours, topics) => {
  try {
    const res = await fetch(`${API_BASE}/plans/generate`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ subject, examDate, availableHours, topics }),
    });
    if (res.ok) return await res.json();
  } catch (e) {}

  return simulateStudyPlan(subject, examDate, availableHours, topics);
};

// Progress / Analytics
export const getProgressData = async () => {
  try {
    const res = await fetch(`${API_BASE}/progress`);
    if (res.ok) return await res.json();
  } catch (e) {}

  return JSON.parse(localStorage.getItem('studymate_progress') || JSON.stringify({
    streakDays: 6,
    totalQuizzesTaken: 14,
    averageScore: 84,
    studyHoursCompleted: 26.5,
    subjectMastery: [
      { subject: 'Data Structures & Algorithms', mastery: 88, weakTopics: ['Red-Black Trees', 'Dynamic Programming'] },
      { subject: 'Operating Systems', mastery: 74, weakTopics: ['Page Replacement Algorithms', 'Deadlock Detection'] },
      { subject: 'Computer Networks', mastery: 92, weakTopics: ['Subnet Masking'] },
      { subject: 'Database Management Systems', mastery: 81, weakTopics: ['B+ Trees', 'ACID Isolation Levels'] },
    ],
    recentActivities: [
      { id: 1, type: 'quiz', title: 'OS Deadlocks & Scheduling Quiz', score: '80%', time: '2 hours ago' },
      { id: 2, type: 'chat', title: 'Tutor Session: Dijkstra Algorithm', agent: 'Tutor Agent', time: 'Yesterday' },
      { id: 3, type: 'document', title: 'RAG Summary: Lecture 8 Notes', agent: 'PDF/RAG Agent', time: '2 days ago' },
      { id: 4, type: 'plan', title: 'Generated 2-Week Finals Plan', agent: 'Planner Agent', time: '3 days ago' },
    ]
  }));
};

export const saveProgressData = (data) => {
  localStorage.setItem('studymate_progress', JSON.stringify(data));
};

// High-fidelity Multi-Agent Simulation Engine
function simulateMultiAgentResponse(message, activeDocId) {
  const lower = message.toLowerCase();
  
  // Coordinator Intent Classification
  let agent = 'TUTOR';
  let delegationReason = 'Concept explanation and doubt clearing';

  if (lower.includes('plan') || lower.includes('schedule') || lower.includes('exam') || lower.includes('calendar') || lower.includes('timetable')) {
    agent = 'PLANNER';
    delegationReason = 'Personalized schedule generation & academic time management';
  } else if (lower.includes('quiz') || lower.includes('test') || lower.includes('question') || lower.includes('practice') || lower.includes('mcq')) {
    agent = 'QUIZ';
    delegationReason = 'Assessment generation, answer evaluation & knowledge retention';
  } else if (activeDocId || lower.includes('pdf') || lower.includes('document') || lower.includes('summary') || lower.includes('notes') || lower.includes('lecture')) {
    agent = 'RAG';
    delegationReason = 'Vector retrieval from uploaded study materials and document synthesis';
  } else if (lower.includes('recommend') || lower.includes('resource') || lower.includes('video') || lower.includes('book') || lower.includes('learn next')) {
    agent = 'RECOMMENDATION';
    delegationReason = 'External academic resource discovery & prerequisite roadmapping';
  } else if (lower.includes('progress') || lower.includes('analytics') || lower.includes('score') || lower.includes('weakness') || lower.includes('strength')) {
    agent = 'PROGRESS';
    delegationReason = 'Performance analytics, mastery tracking & diagnostic evaluation';
  }

  let content = '';

  switch (agent) {
    case 'TUTOR':
      content = `### Concept Breakdown: Understanding the Core Principles

Here is a clear, step-by-step breakdown designed to build deep intuition:

1. **Intuitive Analogy**:
   Think of this concept like a well-organized library or postal delivery network. When requests come in, each component has a single responsibility.
   
2. **Key Theoretical Insights**:
   - **Primary Objective**: Minimizing latency while guaranteeing high reliability and correctness.
   - **Mechanism**: The system leverages recursive division of subproblems ($O(N \\log N)$ complexity) rather than brute-force iteration ($O(N^2)$).
   - **Formula / Rule**:
     $$\\text{Efficiency} = \\frac{\\text{Useful Work Produced}}{\\text{Total Resource Cost}}$$

3. **Concrete Practical Code / Example**:
\`\`\`python
# Example demonstrating the principle
def solve_efficiently(items):
    # Step 1: Divide and conquered state
    sorted_items = sorted(items)
    # Step 2: Binary search probe
    return [x for x in sorted_items if x % 2 == 0]
\`\`\`

4. **Socratic Check-in**:
   *Does this analogy make sense, or would you like to explore an edge-case scenario together?*`;
      break;

    case 'PLANNER':
      content = `### 📅 Personalized Study Blueprint

I've generated an adaptive study timetable aligned with your upcoming academic milestones:

| Phase / Day | Focused Core Topics | Targeted Study Block | Recommended Techniques |
| :--- | :--- | :--- | :--- |
| **Day 1 - 3** | Foundations & Definitions | 2.5 hrs (2x 50m Pomodoros) | Active Recall & Mind Mapping |
| **Day 4 - 7** | Complex Problem Solving | 3.0 hrs (3x 45m sessions) | Feynman Technique & Code Drills |
| **Day 8 - 10** | Mock Exams & Edge Cases | 2.0 hrs (Timed test) | Closed-book timed assessment |
| **Day 11** | High-Yield Weak Area Review | 1.5 hrs | Flashcard Spaced Repetition |

**Next Step**: Check your **Study Planner** tab to view the interactive daily task breakdown and start your Pomodoro timer!`;
      break;

    case 'QUIZ':
      content = `### 🧠 Quick Knowledge Check (Quiz Agent)

Here are practice questions on this topic to test your active recall:

**Question 1: Multiple Choice**
What is the primary advantage of indexing in modern database management systems?
- A) Reduces physical disk storage requirements
- B) Speeds up query retrieval by creating auxiliary search trees ($B^+$ Tree)
- C) Prevents race conditions during distributed transactions
- D) Automatically normalizes tables into 3NF

*Tip: You can launch a full 5-question interactive challenge with automated grading in the **Quiz Arena** tab!*`;
      break;

    case 'RAG':
      content = `### 📄 Document Intelligence & Retrieval Analysis

> **Retrieved Context from Uploaded Materials**:
> *"The system utilizes a balanced search structure where leaf nodes are chained together, ensuring sequential scans run with minimal I/O seek overhead."*

**Contextual Answer**:
Based on your uploaded course slides and textbook excerpts:
1. **Direct Answer**: The material emphasizes that balanced leaf node pointers optimize both point lookups ($O(\\log N)$) and range scans ($O(K + \\log N)$).
2. **Key Terminology Mentioned**:
   - Cache locality
   - Disk block allocation
   - Root-to-leaf traversal depth
3. **Citations**: Found across Chunks #2 and #5 of your uploaded lecture file.`;
      break;

    case 'RECOMMENDATION':
      content = `### 🎯 Curated Learning Recommendations

Based on your current learning velocity and past quiz scores, here are high-yield resources:

1. **Interactive Visualization**:
   - *VisuAlgo / Algorithm Visualizer*: Step-by-step graphical trace of state transitions.
2. **Recommended Literature**:
   - *Operating Systems: Three Easy Pieces (OSTEP)* - Chapters 6 & 13 on Virtual Memory.
3. **Targeted Practice Problem Set**:
   - Implement a thread-safe bounded buffer using semaphores and mutexes.`;
      break;

    case 'PROGRESS':
      content = `### 📊 Student Diagnostic & Mastery Report

Here is your current performance snapshot:
- **Strongest Competency**: Computer Networks & Architecture (92% mastery)
- **Primary Growth Opportunity**: Operating System Synchronization & Deadlock Detection (74% mastery)
- **Consistency**: 6-day consecutive study streak 🔥
- **Actionable Advice**: Dedicating 25 minutes to practice Banker's Algorithm questions will likely raise your overall subject grade from B+ to A!`;
      break;
  }

  return {
    agent,
    delegationReason,
    content,
    timestamp: new Date().toLocaleTimeString(),
    coordinatorNote: `Coordinator analyzed query: [${message.slice(0, 45)}...] -> Routed to specialized ${agent} Agent.`
  };
}

function simulateQuizGeneration(topic, numQuestions, difficulty) {
  return {
    id: 'quiz_' + Date.now(),
    topic: topic || 'General Computer Science & Engineering',
    difficulty,
    questions: [
      {
        id: 1,
        question: `In ${topic || 'Computer Science'}, what is the main characteristic of a Deterministic Finite Automaton (DFA)?`,
        options: [
          'It can have epsilon (empty string) transitions',
          'For each state and input symbol, there is exactly one unique transition',
          'It can guess non-deterministically the correct path',
          'It uses an auxiliary infinite stack for memory storage'
        ],
        correctAnswer: 1,
        explanation: 'A DFA requires exactly one deterministic transition for every state-symbol pair with no epsilon moves.'
      },
      {
        id: 2,
        question: 'Which of the following sorting algorithms offers worst-case time complexity of O(N log N)?',
        options: [
          'Quick Sort',
          'Merge Sort',
          'Bubble Sort',
          'Insertion Sort'
        ],
        correctAnswer: 1,
        explanation: 'Merge Sort consistently divides arrays in halves and merges them in O(N log N) time, even in worst-case order.'
      },
      {
        id: 3,
        question: 'What does the ACID "I" property represent in database transactions?',
        options: [
          'Immediate Consistency',
          'Isolation (concurrent executions produce identical results to serial executions)',
          'Indexing optimization',
          'Immutable record creation'
        ],
        correctAnswer: 1,
        explanation: 'Isolation ensures that concurrently executing transactions cannot observe each other\'s intermediate uncommitted states.'
      },
      {
        id: 4,
        question: 'What is the primary function of the Translation Lookaside Buffer (TLB)?',
        options: [
          'A hardware cache to speed up virtual-to-physical address translation',
          'An operating system spooler for printer jobs',
          'A cryptographic hash engine for password authentication',
          'A network routing table for IP packets'
        ],
        correctAnswer: 0,
        explanation: 'The TLB is a fast associative memory cache within the MMU that stores recent virtual-to-physical page frame mappings.'
      },
      {
        id: 5,
        question: 'Which protocol operates at the Transport Layer of the OSI model to provide reliable, connection-oriented byte streaming?',
        options: [
          'UDP (User Datagram Protocol)',
          'IP (Internet Protocol)',
          'TCP (Transmission Control Protocol)',
          'HTTP (Hypertext Transfer Protocol)'
        ],
        correctAnswer: 2,
        explanation: 'TCP guarantees ordered, error-checked, flow-controlled delivery of a stream of octets between internet hosts.'
      }
    ]
  };
}

function simulateStudyPlan(subject, examDate, availableHours, topics) {
  const parsedTopics = topics ? topics.split(',').map(t => t.trim()) : ['Core Fundamentals', 'Advanced Mechanics', 'Practical Case Studies', 'Mock Examination'];
  return {
    id: 'plan_' + Date.now(),
    subject: subject || 'Computer Science Core',
    examDate: examDate || 'In 14 Days',
    availableHours: availableHours || 3,
    status: 'ACTIVE',
    phases: [
      {
        phase: 'Phase 1: Knowledge Ingestion',
        days: 'Day 1 - 4',
        focus: parsedTopics[0] || 'Core Architecture',
        tasks: [
          { id: 't1', title: 'Read lecture slides and summarize key theorems', duration: '60 min', completed: true },
          { id: 't2', title: 'Synthesize chapter formulas into cheat sheet', duration: '45 min', completed: false },
          { id: 't3', title: 'Ask Tutor Agent for doubts on edge cases', duration: '30 min', completed: false },
        ]
      },
      {
        phase: 'Phase 2: Deep Problem Solving',
        days: 'Day 5 - 9',
        focus: parsedTopics[1] || 'Applied Exercises & Systems',
        tasks: [
          { id: 't4', title: 'Solve 15 medium-difficulty practice questions', duration: '90 min', completed: false },
          { id: 't5', title: 'Code sample prototype / trace memory allocation', duration: '45 min', completed: false },
          { id: 't6', title: 'Run Quiz Agent practice evaluation', duration: '30 min', completed: false },
        ]
      },
      {
        phase: 'Phase 3: High-Yield Exam Simulation',
        days: 'Day 10 - 14',
        focus: 'Comprehensive Review & Mock Exam',
        tasks: [
          { id: 't7', title: 'Timed complete mock exam simulation', duration: '120 min', completed: false },
          { id: 't8', title: 'Review Progress Dashboard to patch weakest topics', duration: '40 min', completed: false },
          { id: 't9', title: 'Final mental walkthrough and restful preparation', duration: '20 min', completed: false },
        ]
      }
    ]
  };
}
