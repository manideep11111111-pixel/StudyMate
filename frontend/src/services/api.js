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

// ----------------- Authentication Services ----------------- //

export const getCurrentUser = () => {
  try {
    const raw =
      localStorage.getItem('studymate_user') || sessionStorage.getItem('studymate_user');
    return raw ? JSON.parse(raw) : null;
  } catch (e) {
    return null;
  }
};

function storeSessionUser(user, rememberMe = true) {
  localStorage.removeItem('studymate_user');
  sessionStorage.removeItem('studymate_user');
  const storage = rememberMe ? localStorage : sessionStorage;
  storage.setItem('studymate_user', JSON.stringify(user));
}

function getAuthHeaders(extra = {}) {
  const user = getCurrentUser();
  return {
    ...(user?.token ? { Authorization: `Bearer ${user.token}` } : {}),
    ...extra,
  };
}

export const logoutUser = () => {
  localStorage.removeItem('studymate_user');
  sessionStorage.removeItem('studymate_user');
};

async function authFetch(url, options = {}) {
  const res = await fetch(url, {
    ...options,
    headers: getAuthHeaders(options.headers || {}),
  });
  if (res.status === 401) {
    logoutUser();
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new Event('studymate:unauthorized'));
    }
  }
  return res;
}

export const verifySession = async () => {
  const current = getCurrentUser();
  if (!current?.token) return null;

  try {
    const res = await authFetch(`${API_BASE}/auth/me`);
    if (res.ok) {
      const fresh = await res.json();
      const merged = { ...fresh, token: current.token };
      const rememberMe = Boolean(localStorage.getItem('studymate_user'));
      storeSessionUser(merged, rememberMe);
      return merged;
    }
    if (res.status === 401 || res.status === 404) {
      logoutUser();
      return null;
    }
  } catch (e) {
    // Backend unreachable; retain local session for offline fallback
  }
  return current;
};

export const loginUser = async (email, password, rememberMe = true) => {
  if (!email || !password) {
    throw new Error('Email and password are required.');
  }

  try {
    const res = await fetch(`${API_BASE}/auth/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password }),
    });
    if (res.ok) {
      const user = await res.json();
      storeSessionUser(user, rememberMe);
      return user;
    }
    if (res.status === 401 || res.status === 400) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Invalid email or password.');
    }
  } catch (e) {
    if (e.message && !e.message.includes('fetch')) {
      throw e;
    }
    console.warn('Backend auth endpoint unavailable, using client-side auth validation.');
  }

  // Offline fallback: validate against demo credentials or locally registered accounts
  const cleanEmail = email.trim().toLowerCase();
  if (cleanEmail === 'alex.chen@university.edu' && password === 'password123') {
    const demo = {
      id: 'usr_guest_demo',
      name: 'Alex Chen',
      email: 'alex.chen@university.edu',
      targetExam: 'Computer Systems & OS Finals',
      role: 'student',
      initials: 'AC',
      avatarBg: 'from-emerald-500 to-teal-600',
      createdAt: new Date().toISOString(),
    };
    storeSessionUser(demo, rememberMe);
    return demo;
  }

  const registered = JSON.parse(localStorage.getItem('studymate_registered_users') || '[]');
  const found = registered.find((u) => u.email.toLowerCase() === cleanEmail);
  if (!found || found.password !== password) {
    throw new Error('Invalid email or password.');
  }

  const { password: _pw, ...safeUser } = found;
  storeSessionUser(safeUser, rememberMe);
  return safeUser;
};

export const registerUser = async (name, email, password, targetExam) => {
  if (!email || !password || !name) {
    throw new Error('Name, email, and password are required.');
  }

  try {
    const res = await fetch(`${API_BASE}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name, email, password, targetExam }),
    });
    if (res.ok) {
      const user = await res.json();
      storeSessionUser(user, true);
      return user;
    }
    if (res.status === 409 || res.status === 400) {
      const err = await res.json().catch(() => ({}));
      throw new Error(err.detail || 'Registration failed.');
    }
  } catch (e) {
    if (e.message && !e.message.includes('fetch')) {
      throw e;
    }
    console.warn('Backend register endpoint unavailable, using client-side registration.');
  }

  const cleanEmail = email.trim().toLowerCase();
  const registered = JSON.parse(localStorage.getItem('studymate_registered_users') || '[]');
  if (registered.some((u) => u.email.toLowerCase() === cleanEmail)) {
    throw new Error('An account with this email already exists.');
  }

  const initials = name.split(' ').map((n) => n[0]).join('').slice(0, 2).toUpperCase() || 'ST';
  const newUser = {
    id: 'usr_' + Date.now(),
    name: name.trim(),
    email: cleanEmail,
    targetExam: targetExam || 'Computer Science Finals',
    role: 'student',
    initials,
    avatarBg: 'from-pink-600 to-purple-600',
    createdAt: new Date().toISOString(),
  };

  registered.push({ ...newUser, password });
  localStorage.setItem('studymate_registered_users', JSON.stringify(registered));
  storeSessionUser(newUser, true);

  return newUser;
};

export const loginAsGuest = async () => {
  try {
    const res = await fetch(`${API_BASE}/auth/demo`, { method: 'POST' });
    if (res.ok) {
      const guestUser = await res.json();
      storeSessionUser(guestUser, true);
      return guestUser;
    }
  } catch (e) {}

  const guestUser = {
    id: 'usr_guest_demo',
    name: 'Alex Chen',
    email: 'alex.chen@university.edu',
    targetExam: 'Computer Systems & OS Finals',
    role: 'student',
    initials: 'AC',
    avatarBg: 'from-emerald-500 to-teal-600',
    createdAt: new Date().toISOString(),
  };
  storeSessionUser(guestUser, true);
  return guestUser;
};

export const updateUserProfile = async (name, targetExam) => {
  const current = getCurrentUser();
  const res = await authFetch(`${API_BASE}/auth/profile`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, targetExam }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update profile.');
  }
  const updated = await res.json();
  const merged = { ...updated, token: current?.token };
  const rememberMe = Boolean(localStorage.getItem('studymate_user'));
  storeSessionUser(merged, rememberMe);
  return merged;
};

export const changeUserPassword = async (currentPassword, newPassword) => {
  const res = await authFetch(`${API_BASE}/auth/change-password`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ currentPassword, newPassword }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.detail || 'Failed to update password.');
  }
  return await res.json();
};

// Direct browser-to-Gemini REST API caller
export const callDirectGemini = async (message, config, activeDocId = null) => {
  if (!config.geminiKey) return null;

  try {
    let docContext = '';
    if (activeDocId) {
      const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
      const doc = storedDocs.find((d) => d.id === activeDocId);
      if (doc && doc.chunks?.length) {
        docContext = `\nContext from student's notes (${doc.name}):\n` + doc.chunks.slice(0, 3).join('\n---\n');
      }
    }

    const systemPrompt = `You are the AI Coordinator and Specialist Academic Tutor in StudyMate AI, a personalized virtual study assistant.
Be friendly, encouraging, and academically rigorous.
Format output using clean markdown with headers, bullet points, and LaTeX ($...$ inline, $$...$$ block).
If the student greets you (e.g. hi, hello), greet them warmly and offer specific academic study suggestions.`;

    const model = config.model && config.model.includes('gemini') ? config.model : 'gemini-1.5-flash';
    const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${config.geminiKey}`;

    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        system_instruction: {
          parts: [{ text: systemPrompt + (docContext ? `\n\n${docContext}` : '') }],
        },
        contents: [
          {
            role: 'user',
            parts: [{ text: message }],
          },
        ],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text;
      if (text) {
        return {
          agent: activeDocId ? 'RAG' : 'TUTOR',
          delegationReason: `Live Gemini (${model})`,
          content: text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          coordinatorNote: 'Live response streamed directly via Google Gemini API.',
        };
      }
    }
  } catch (err) {
    console.warn('Direct Gemini API call failed:', err);
  }
  return null;
};

// Direct browser-to-OpenAI REST API caller
export const callDirectOpenAI = async (message, config, activeDocId = null) => {
  if (!config.openaiKey) return null;

  try {
    let docContext = '';
    if (activeDocId) {
      const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
      const doc = storedDocs.find((d) => d.id === activeDocId);
      if (doc && doc.chunks?.length) {
        docContext = `\nContext from student's notes (${doc.name}):\n` + doc.chunks.slice(0, 3).join('\n---\n');
      }
    }

    const model = config.model && config.model.includes('gpt') ? config.model : 'gpt-4o-mini';
    const res = await fetch('https://api.openai.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${config.openaiKey}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          {
            role: 'system',
            content:
              'You are the AI Coordinator and Specialist Academic Tutor in StudyMate AI. Use clean markdown and LaTeX.' +
              docContext,
          },
          { role: 'user', content: message },
        ],
      }),
    });

    if (res.ok) {
      const data = await res.json();
      const text = data.choices?.[0]?.message?.content;
      if (text) {
        return {
          agent: activeDocId ? 'RAG' : 'TUTOR',
          delegationReason: `Live OpenAI (${model})`,
          content: text,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
          coordinatorNote: 'Live response streamed directly via OpenAI API.',
        };
      }
    }
  } catch (err) {
    console.warn('Direct OpenAI API call failed:', err);
  }
  return null;
};

// ----------------- Chat & History ----------------- //

function getLocalChatKey() {
  const user = getCurrentUser();
  return `studymate_chat_${user?.id || 'guest'}`;
}

export const getChatHistory = async () => {
  try {
    const res = await authFetch(`${API_BASE}/coordinator/history`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const history = await res.json();
      localStorage.setItem(getLocalChatKey(), JSON.stringify(history));
      return history;
    }
  } catch (e) {}
  return JSON.parse(localStorage.getItem(getLocalChatKey()) || '[]');
};

export const clearChatHistory = async () => {
  try {
    await authFetch(`${API_BASE}/coordinator/history`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  } catch (e) {}
  localStorage.removeItem(getLocalChatKey());
  return true;
};

export const sendCoordinatorMessage = async (message, chatHistory = [], activeDocId = null) => {
  const config = getStoredConfig();

  // Try Backend API (FastAPI + SQLite or Spring Boot + MongoDB)
  try {
    const res = await authFetch(`${API_BASE}/coordinator/chat`, {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'X-API-Provider': config.provider,
        'X-Gemini-Key': config.geminiKey,
        'X-OpenAI-Key': config.openaiKey,
      }),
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
    console.warn('Backend API connection unavailable, attempting direct provider or simulator:', err);
  }

  let response;
  if (config.provider === 'gemini' && config.geminiKey) {
    response = await callDirectGemini(message, config, activeDocId);
  } else if (config.provider === 'openai' && config.openaiKey) {
    response = await callDirectOpenAI(message, config, activeDocId);
  }

  if (!response) {
    response = simulateMultiAgentResponse(message, activeDocId);
  }

  // Fallback local persistence
  const key = getLocalChatKey();
  const saved = JSON.parse(localStorage.getItem(key) || '[]');
  const now = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  saved.push(
    { id: 'user_' + Date.now(), role: 'user', content: message, documentId: activeDocId, timestamp: now },
    {
      id: 'assistant_' + (Date.now() + 1),
      role: 'assistant',
      agent: 'COORDINATOR',
      delegatedTo: response.agent || 'TUTOR',
      delegationReason: response.delegationReason,
      coordinatorNote: response.coordinatorNote,
      content: response.content,
      documentId: activeDocId,
      timestamp: response.timestamp || now,
    }
  );
  localStorage.setItem(key, JSON.stringify(saved.slice(-100)));

  return response;
};

// ----------------- Documents / RAG ----------------- //

export const uploadDocument = async (file) => {
  const formData = new FormData();
  formData.append('file', file);
  const config = getStoredConfig();

  try {
    const res = await authFetch(`${API_BASE}/documents/upload`, {
      method: 'POST',
      headers: getAuthHeaders({
        'X-API-Provider': config.provider,
        'X-Gemini-Key': config.geminiKey,
        'X-OpenAI-Key': config.openaiKey,
      }),
      body: formData,
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (err) {
    console.warn('Backend unavailable, indexing document locally:', err);
  }

  const text = await file.text().catch(() => 'Sample extracted document text...');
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
    chunks: chunks.length > 0 ? chunks : ['Sample content extracted and indexed in vector database.'],
  };

  const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
  storedDocs.unshift(doc);
  localStorage.setItem('studymate_docs', JSON.stringify(storedDocs));
  return doc;
};

export const getDocuments = async () => {
  try {
    const res = await authFetch(`${API_BASE}/documents`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) return await res.json();
  } catch (e) {}
  return JSON.parse(localStorage.getItem('studymate_docs') || '[]');
};

export const deleteDocument = async (id) => {
  try {
    await authFetch(`${API_BASE}/documents/${id}`, {
      method: 'DELETE',
      headers: getAuthHeaders(),
    });
  } catch (e) {}
  const storedDocs = JSON.parse(localStorage.getItem('studymate_docs') || '[]');
  const updated = storedDocs.filter((d) => d.id !== id);
  localStorage.setItem('studymate_docs', JSON.stringify(updated));
  return true;
};

// ----------------- Quizzes ----------------- //

export const generateQuiz = async (topic, numQuestions = 5, difficulty = 'medium') => {
  const config = getStoredConfig();
  try {
    const res = await authFetch(`${API_BASE}/quizzes/generate`, {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'X-API-Provider': config.provider,
        'X-Gemini-Key': config.geminiKey,
        'X-OpenAI-Key': config.openaiKey,
      }),
      body: JSON.stringify({ topic, numQuestions, difficulty, config }),
    });
    if (res.ok) return await res.json();
  } catch (e) {}

  return simulateQuizGeneration(topic, numQuestions, difficulty);
};

export const submitQuizResult = async (quizId, studentScore, correctCount, totalCount, topic) => {
  try {
    const res = await authFetch(`${API_BASE}/quizzes/${quizId}/submit`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ studentScore, correctCount, totalCount, topic }),
    });
    if (res.ok) return await res.json();
  } catch (e) {}

  // Offline local fallback update
  const progress = await getProgressData();
  const updated = {
    ...progress,
    totalQuizzesTaken: (progress.totalQuizzesTaken || 0) + 1,
    averageScore: Math.round(((progress.averageScore || 80) + studentScore) / 2),
    recentActivities: [
      {
        id: Date.now(),
        type: 'quiz',
        title: `${topic} Quiz`,
        score: `${studentScore}%`,
        time: 'Just now',
      },
      ...(progress.recentActivities || []).slice(0, 5),
    ],
  };
  saveProgressData(updated);
  return { id: quizId, studentScore };
};

// ----------------- Study Plans ----------------- //

export const getLatestStudyPlan = async () => {
  try {
    const res = await authFetch(`${API_BASE}/plans/latest`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      const plan = await res.json();
      localStorage.setItem('studymate_latest_plan', JSON.stringify(plan));
      return plan;
    }
  } catch (e) {}
  const local = localStorage.getItem('studymate_latest_plan');
  return local ? JSON.parse(local) : null;
};

export const generateStudyPlan = async (subject, examDate, availableHours, topics) => {
  const config = getStoredConfig();
  try {
    const res = await authFetch(`${API_BASE}/plans/generate`, {
      method: 'POST',
      headers: getAuthHeaders({
        'Content-Type': 'application/json',
        'X-API-Provider': config.provider,
        'X-Gemini-Key': config.geminiKey,
        'X-OpenAI-Key': config.openaiKey,
      }),
      body: JSON.stringify({ subject, examDate, availableHours, topics, config }),
    });
    if (res.ok) {
      const plan = await res.json();
      localStorage.setItem('studymate_latest_plan', JSON.stringify(plan));
      return plan;
    }
  } catch (e) {}

  const simulated = simulateStudyPlan(subject, examDate, availableHours, topics);
  localStorage.setItem('studymate_latest_plan', JSON.stringify(simulated));
  return simulated;
};

export const toggleStudyPlanTask = async (planId, taskId, completed) => {
  try {
    const res = await authFetch(`${API_BASE}/plans/${planId}/tasks`, {
      method: 'PATCH',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ taskId, completed }),
    });
    if (res.ok) {
      const updated = await res.json();
      localStorage.setItem('studymate_latest_plan', JSON.stringify(updated));
      return updated;
    }
  } catch (e) {}
  return null;
};

// ----------------- Progress / Analytics ----------------- //

export const getProgressData = async () => {
  try {
    const res = await authFetch(`${API_BASE}/progress`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) return await res.json();
  } catch (e) {}

  return JSON.parse(
    localStorage.getItem('studymate_progress') ||
      JSON.stringify({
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
        ],
      })
  );
};

export const logStudyActivity = async (type, title, durationMinutes = 0, agent = null, score = null) => {
  try {
    const res = await authFetch(`${API_BASE}/progress/activity`, {
      method: 'POST',
      headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
      body: JSON.stringify({ type, title, durationMinutes, agent, score }),
    });
    if (res.ok) return await res.json();
  } catch (e) {}
  return null;
};

export const saveProgressData = (data) => {
  localStorage.setItem('studymate_progress', JSON.stringify(data));
};

// ----------------- Client-side Simulation Fallbacks ----------------- //

function simulateMultiAgentResponse(message, activeDocId) {
  const lower = message.toLowerCase().trim();
  const greetings = ['hi', 'hello', 'hey', 'hola', 'greetings', 'good morning', 'good evening', 'howdy'];
  if (greetings.includes(lower) || greetings.some((g) => lower.startsWith(g + ' '))) {
    return {
      agent: 'COORDINATOR',
      delegationReason: 'Welcome & Intent Discovery',
      content: `### Welcome to StudyMate AI! 👋\n\nI am your personalized virtual study assistant. How can I help you today?\n- 🧠 **Ask a doubt** (e.g., *Explain Dijkstra's algorithm*)\n- 📅 **Build a timetable** (e.g., *Create a 14-day study plan*)\n- 🎯 **Test yourself in Quiz Arena**\n- 📄 **Ask questions based on your uploaded lecture notes**`,
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      coordinatorNote: 'Greeting recognized.',
    };
  }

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
      content = `### Concept Breakdown: Understanding the Core Principles\n\nHere is a clear, step-by-step breakdown designed to build deep intuition:\n\n1. **Intuitive Analogy**:\n   Think of this concept like a well-organized library or postal delivery network. When requests come in, each component has a single responsibility.\n\n2. **Key Theoretical Insights**:\n   - **Primary Objective**: Minimizing latency while guaranteeing high reliability and correctness.\n   - **Mechanism**: The system leverages recursive division of subproblems ($O(N \\log N)$ complexity) rather than brute-force iteration ($O(N^2)$).\n   - **Formula / Rule**:\n     $$\\text{Efficiency} = \\frac{\\text{Useful Work Produced}}{\\text{Total Resource Cost}}$$\n\n3. **Socratic Check-in**:\n   *Does this analogy make sense, or would you like to explore an edge-case scenario together?*`;
      break;
    case 'PLANNER':
      content = `### 📅 Personalized Study Blueprint\n\nI've generated an adaptive study timetable aligned with your upcoming academic milestones:\n\n| Phase / Day | Focused Core Topics | Targeted Study Block | Recommended Techniques |\n| :--- | :--- | :--- | :--- |\n| **Day 1 - 3** | Foundations & Definitions | 2.5 hrs (2x 50m Pomodoros) | Active Recall & Mind Mapping |\n| **Day 4 - 7** | Complex Problem Solving | 3.0 hrs (3x 45m sessions) | Feynman Technique & Code Drills |\n| **Day 8 - 10** | Mock Exams & Edge Cases | 2.0 hrs (Timed test) | Closed-book timed assessment |\n| **Day 11** | High-Yield Weak Area Review | 1.5 hrs | Flashcard Spaced Repetition |\n\n**Next Step**: Check your **Study Planner** tab to view the interactive daily task breakdown and start your Pomodoro timer!`;
      break;
    case 'QUIZ':
      content = `### 🧠 Quick Knowledge Check (Quiz Agent)\n\n**Question 1: Multiple Choice**\nWhat is the primary advantage of indexing in modern database management systems?\n- A) Reduces physical disk storage requirements\n- B) Speeds up query retrieval by creating auxiliary search trees ($B^+$ Tree)\n- C) Prevents race conditions during distributed transactions\n- D) Automatically normalizes tables into 3NF\n\n*Tip: You can launch a full 5-question interactive challenge with automated grading in the **Quiz Arena** tab!*`;
      break;
    case 'RAG':
      content = `### 📄 Document Intelligence & Retrieval Analysis\n\n> **Retrieved Context from Uploaded Materials**:\n> *"The system utilizes a balanced search structure where leaf nodes are chained together, ensuring sequential scans run with minimal I/O seek overhead."*\n\n**Contextual Answer**:\n1. **Direct Answer**: Balanced leaf node pointers optimize both point lookups ($O(\\log N)$) and range scans ($O(K + \\log N)$).\n2. **Citations**: Found across Chunks #2 and #5 of your uploaded lecture file.`;
      break;
    case 'RECOMMENDATION':
      content = `### 🎯 Curated Learning Recommendations\n\n1. **Interactive Visualization**: *VisuAlgo / Algorithm Visualizer*\n2. **Recommended Literature**: *Operating Systems: Three Easy Pieces (OSTEP)*\n3. **Targeted Practice Problem Set**: Implement a thread-safe bounded buffer using semaphores and mutexes.`;
      break;
    case 'PROGRESS':
      content = `### 📊 Student Diagnostic & Mastery Report\n\n- **Strongest Competency**: Computer Networks & Architecture (92% mastery)\n- **Primary Growth Opportunity**: Operating System Synchronization & Deadlock Detection (74% mastery)\n- **Consistency**: 6-day consecutive study streak 🔥`;
      break;
  }

  return {
    agent,
    delegationReason,
    content,
    timestamp: new Date().toLocaleTimeString(),
    coordinatorNote: `Coordinator analyzed query: [${message.slice(0, 45)}...] -> Routed to specialized ${agent} Agent.`,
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
          'It uses an auxiliary infinite stack for memory storage',
        ],
        correctAnswer: 1,
        explanation: 'A DFA requires exactly one deterministic transition for every state-symbol pair with no epsilon moves.',
      },
      {
        id: 2,
        question: 'Which of the following sorting algorithms offers worst-case time complexity of O(N log N)?',
        options: ['Quick Sort', 'Merge Sort', 'Bubble Sort', 'Insertion Sort'],
        correctAnswer: 1,
        explanation: 'Merge Sort consistently divides arrays in halves and merges them in O(N log N) time, even in worst-case order.',
      },
      {
        id: 3,
        question: 'What does the ACID "I" property represent in database transactions?',
        options: [
          'Immediate Consistency',
          'Isolation (concurrent executions produce identical results to serial executions)',
          'Indexing optimization',
          'Immutable record creation',
        ],
        correctAnswer: 1,
        explanation: "Isolation ensures that concurrently executing transactions cannot observe each other's intermediate uncommitted states.",
      },
      {
        id: 4,
        question: 'What is the primary function of the Translation Lookaside Buffer (TLB)?',
        options: [
          'A hardware cache to speed up virtual-to-physical address translation',
          'An operating system spooler for printer jobs',
          'A cryptographic hash engine for password authentication',
          'A network routing table for IP packets',
        ],
        correctAnswer: 0,
        explanation: 'The TLB is a fast associative memory cache within the MMU that stores recent virtual-to-physical page frame mappings.',
      },
      {
        id: 5,
        question: 'Which protocol operates at the Transport Layer of the OSI model to provide reliable, connection-oriented byte streaming?',
        options: [
          'UDP (User Datagram Protocol)',
          'IP (Internet Protocol)',
          'TCP (Transmission Control Protocol)',
          'HTTP (Hypertext Transfer Protocol)',
        ],
        correctAnswer: 2,
        explanation: 'TCP guarantees ordered, error-checked, flow-controlled delivery of a stream of octets between internet hosts.',
      },
    ].slice(0, numQuestions),
  };
}

function simulateStudyPlan(subject, examDate, availableHours, topics) {
  const parsedTopics = topics
    ? topics.split(',').map((t) => t.trim())
    : ['Core Fundamentals', 'Advanced Mechanics', 'Practical Case Studies', 'Mock Examination'];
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
        ],
      },
      {
        phase: 'Phase 2: Deep Problem Solving',
        days: 'Day 5 - 9',
        focus: parsedTopics[1] || 'Applied Exercises & Systems',
        tasks: [
          { id: 't4', title: 'Solve 15 medium-difficulty practice questions', duration: '90 min', completed: false },
          { id: 't5', title: 'Code sample prototype / trace memory allocation', duration: '45 min', completed: false },
          { id: 't6', title: 'Run Quiz Agent practice evaluation', duration: '30 min', completed: false },
        ],
      },
      {
        phase: 'Phase 3: High-Yield Exam Simulation',
        days: 'Day 10 - 14',
        focus: 'Comprehensive Review & Mock Exam',
        tasks: [
          { id: 't7', title: 'Timed complete mock exam simulation', duration: '120 min', completed: false },
          { id: 't8', title: 'Review Progress Dashboard to patch weakest topics', duration: '40 min', completed: false },
          { id: 't9', title: 'Final mental walkthrough and restful preparation', duration: '20 min', completed: false },
        ],
      },
    ],
  };
}
