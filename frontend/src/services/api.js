// StudyMate AI Client API (Single Python FastAPI Backend)

const API_BASE = '/api';

export const getStoredConfig = () => {
  return {
    baseUrl: localStorage.getItem('studymate_llm_base_url') || '',
    apiKey: localStorage.getItem('studymate_llm_api_key') || '',
    model: localStorage.getItem('studymate_llm_model') || '',
  };
};

export const saveConfig = (config) => {
  localStorage.setItem('studymate_llm_base_url', (config.baseUrl || '').trim());
  localStorage.setItem('studymate_llm_api_key', (config.apiKey || '').trim());
  localStorage.setItem('studymate_llm_model', (config.model || '').trim());
};

export const clearStoredConfig = () => {
  localStorage.removeItem('studymate_llm_base_url');
  localStorage.removeItem('studymate_llm_api_key');
  localStorage.removeItem('studymate_llm_model');
  return getStoredConfig();
};

export const getServerLLMConfig = async () => {
  try {
    const res = await fetch(`${API_BASE}/config`);
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {}
  return {
    configured: false,
    provider: 'Offline',
    baseUrl: '',
    model: '',
    hasEmbeddingModel: false,
  };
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

function getLLMOverrideHeaders() {
  const cfg = getStoredConfig();
  const headers = {};
  if (cfg.baseUrl) headers['X-LLM-Base-URL'] = cfg.baseUrl;
  if (cfg.apiKey) headers['X-LLM-API-Key'] = cfg.apiKey;
  if (cfg.model) headers['X-LLM-Model'] = cfg.model;
  return headers;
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

async function parseErrorMessage(res, fallback) {
  const err = await res.json().catch(() => ({}));
  return err.detail || err.error || fallback;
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
    // Backend unreachable; keep cached session info until reconnect
  }
  return current;
};

export const loginUser = async (email, password, rememberMe = true) => {
  if (!email || !password) {
    throw new Error('Email and password are required.');
  }

  const res = await fetch(`${API_BASE}/auth/login`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Invalid email or password.'));
  }
  const user = await res.json();
  storeSessionUser(user, rememberMe);
  return user;
};

export const registerUser = async (name, email, password, targetExam) => {
  if (!email || !password || !name) {
    throw new Error('Name, email, and password are required.');
  }

  const res = await fetch(`${API_BASE}/auth/register`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ name, email, password, targetExam }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Registration failed.'));
  }
  const user = await res.json();
  storeSessionUser(user, true);
  return user;
};

export const loginAsGuest = async () => {
  const res = await fetch(`${API_BASE}/auth/demo`, { method: 'POST' });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Demo login unavailable. Check backend server.'));
  }
  const guestUser = await res.json();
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
    throw new Error(await parseErrorMessage(res, 'Failed to update profile.'));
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
    throw new Error(await parseErrorMessage(res, 'Failed to update password.'));
  }
  return await res.json();
};

// ----------------- Chat Sessions & History ----------------- //

export const listChatSessions = async () => {
  try {
    const res = await authFetch(`${API_BASE}/coordinator/sessions`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {}
  return [];
};

export const createChatSession = async (title = 'New chat', documentId = null) => {
  const res = await authFetch(`${API_BASE}/coordinator/sessions`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ title, documentId }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to create chat session.'));
  }
  return await res.json();
};

export const deleteChatSession = async (sessionId) => {
  const res = await authFetch(
    `${API_BASE}/coordinator/sessions/${encodeURIComponent(sessionId)}`,
    {
      method: 'DELETE',
      headers: getAuthHeaders(),
    }
  );
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete chat session.'));
  }
  return true;
};

export const getChatHistory = async (sessionId = null) => {
  try {
    const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
    const res = await authFetch(`${API_BASE}/coordinator/history${query}`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {}
  return [];
};

export const clearChatHistory = async (sessionId = null) => {
  const query = sessionId ? `?session_id=${encodeURIComponent(sessionId)}` : '';
  const res = await authFetch(`${API_BASE}/coordinator/history${query}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to clear chat history.'));
  }
  return true;
};

export const sendCoordinatorMessage = async (
  message,
  chatHistory = [],
  activeDocId = null,
  sessionId = null
) => {
  const config = getStoredConfig();
  const res = await authFetch(`${API_BASE}/coordinator/chat`, {
    method: 'POST',
    headers: getAuthHeaders({
      'Content-Type': 'application/json',
      ...getLLMOverrideHeaders(),
    }),
    body: JSON.stringify({
      message,
      history: chatHistory,
      documentId: activeDocId,
      sessionId,
      config,
    }),
  });

  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Failed to get response from the LLM backend.')
    );
  }
  return await res.json();
};

export const streamCoordinatorMessage = async ({
  message,
  chatHistory = [],
  activeDocId = null,
  sessionId = null,
  signal,
  onEvent,
}) => {
  const config = getStoredConfig();
  const res = await authFetch(`${API_BASE}/coordinator/chat/stream`, {
    method: 'POST',
    headers: getAuthHeaders({
      'Content-Type': 'application/json',
      Accept: 'text/event-stream',
      ...getLLMOverrideHeaders(),
    }),
    body: JSON.stringify({
      message,
      history: chatHistory,
      documentId: activeDocId,
      sessionId,
      config,
    }),
    signal,
  });

  if (!res.ok) {
    throw new Error(
      await parseErrorMessage(res, 'Failed to stream response from the LLM backend.')
    );
  }

  if (!res.body) {
    throw new Error('Streaming is not supported in this browser response.');
  }

  const reader = res.body.getReader();
  const decoder = new TextDecoder('utf-8');
  let buffer = '';

  const processChunk = (rawBlock) => {
    const lines = rawBlock.split('\n');
    for (const rawLine of lines) {
      const line = rawLine.trim();
      if (!line || !line.startsWith('data:')) continue;
      const jsonStr = line.slice(5).trim();
      if (!jsonStr || jsonStr === '[DONE]') continue;
      let parsed;
      try {
        parsed = JSON.parse(jsonStr);
      } catch (e) {
        // Ignore malformed partial JSON frame
        continue;
      }
      onEvent?.(parsed);
    }
  };

  while (true) {
    const { value, done } = await reader.read();
    if (done) break;
    buffer += decoder.decode(value, { stream: true });
    const parts = buffer.split('\n\n');
    buffer = parts.pop() || '';
    for (const part of parts) {
      processChunk(part);
    }
  }

  buffer += decoder.decode();
  if (buffer.trim()) {
    processChunk(buffer);
  }
};

// ----------------- Documents / RAG ----------------- //

export const uploadDocument = async (file) => {
  const formData = new FormData();
  formData.append('file', file);

  const res = await authFetch(`${API_BASE}/documents/upload`, {
    method: 'POST',
    headers: getAuthHeaders(getLLMOverrideHeaders()),
    body: formData,
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to upload and index document.'));
  }
  return await res.json();
};

export const getDocuments = async () => {
  try {
    const res = await authFetch(`${API_BASE}/documents`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) return await res.json();
  } catch (e) {}
  return [];
};

export const deleteDocument = async (id) => {
  const res = await authFetch(`${API_BASE}/documents/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to delete document.'));
  }
  return true;
};

// ----------------- Quizzes ----------------- //

export const generateQuiz = async (topic, numQuestions = 5, difficulty = 'medium') => {
  const config = getStoredConfig();
  const res = await authFetch(`${API_BASE}/quizzes/generate`, {
    method: 'POST',
    headers: getAuthHeaders({
      'Content-Type': 'application/json',
      ...getLLMOverrideHeaders(),
    }),
    body: JSON.stringify({ topic, numQuestions, difficulty, config }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to generate quiz via LLM.'));
  }
  return await res.json();
};

export const submitQuizResult = async (quizId, studentScore, correctCount, totalCount, topic) => {
  const res = await authFetch(`${API_BASE}/quizzes/${quizId}/submit`, {
    method: 'POST',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ studentScore, correctCount, totalCount, topic }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to save quiz score.'));
  }
  return await res.json();
};

export const getQuizById = async (quizId) => {
  const res = await authFetch(`${API_BASE}/quizzes/${encodeURIComponent(quizId)}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load quiz.'));
  }
  return await res.json();
};

// ----------------- Study Plans ----------------- //

export const getLatestStudyPlan = async () => {
  try {
    const res = await authFetch(`${API_BASE}/plans/latest`, {
      headers: getAuthHeaders(),
    });
    if (res.ok) {
      return await res.json();
    }
  } catch (e) {}
  return null;
};

export const generateStudyPlan = async (subject, examDate, availableHours, topics) => {
  const config = getStoredConfig();
  const res = await authFetch(`${API_BASE}/plans/generate`, {
    method: 'POST',
    headers: getAuthHeaders({
      'Content-Type': 'application/json',
      ...getLLMOverrideHeaders(),
    }),
    body: JSON.stringify({ subject, examDate, availableHours, topics, config }),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to generate study plan via LLM.'));
  }
  return await res.json();
};

export const toggleStudyPlanTask = async (planId, taskId, completed) => {
  const res = await authFetch(`${API_BASE}/plans/${planId}/tasks`, {
    method: 'PATCH',
    headers: getAuthHeaders({ 'Content-Type': 'application/json' }),
    body: JSON.stringify({ taskId, completed }),
  });
  if (!res.ok) return null;
  return await res.json();
};

export const getStudyPlanById = async (planId) => {
  const res = await authFetch(`${API_BASE}/plans/${encodeURIComponent(planId)}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load study plan.'));
  }
  return await res.json();
};

// ----------------- Progress / Analytics ----------------- //

export const getProgressData = async () => {
  const res = await authFetch(`${API_BASE}/progress`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    throw new Error(await parseErrorMessage(res, 'Failed to load progress analytics.'));
  }
  return await res.json();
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
