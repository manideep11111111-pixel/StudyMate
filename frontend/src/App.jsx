import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import AuthPage from './components/AuthPage';
import CoordinatorChat from './components/CoordinatorChat';
import DocumentManager from './components/DocumentManager';
import StudyPlannerView from './components/StudyPlannerView';
import QuizArena from './components/QuizArena';
import ProgressDashboard from './components/ProgressDashboard';
import SettingsModal from './components/SettingsModal';
import ProfileModal from './components/ProfileModal';
import {
  getDocuments,
  getServerLLMConfig,
  getStoredConfig,
  getCurrentUser,
  logoutUser,
  loginAsGuest,
  verifySession,
} from './services/api';

export default function App() {
  const [currentUser, setCurrentUser] = useState(getCurrentUser());
  const [activeTab, setActiveTab] = useState('chat');
  const [documents, setDocuments] = useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [isProfileOpen, setIsProfileOpen] = useState(false);
  const [config, setConfig] = useState(getStoredConfig());
  const [serverLLMConfig, setServerLLMConfig] = useState({
    configured: false,
    provider: 'Groq',
    model: '',
  });
  const [selectedDocId, setSelectedDocId] = useState('');
  const [pendingPrompt, setPendingPrompt] = useState('');
  const [pendingQuiz, setPendingQuiz] = useState(null);
  const [pendingPlan, setPendingPlan] = useState(null);

  useEffect(() => {
    getServerLLMConfig().then(setServerLLMConfig);
  }, []);

  const effectiveLLMStatus = {
    configured: Boolean(config.apiKey || serverLLMConfig.configured),
    provider: config.baseUrl
      ? config.baseUrl.includes('groq.com')
        ? 'Groq'
        : config.baseUrl.includes('openai.com')
        ? 'OpenAI'
        : 'Custom LLM'
      : serverLLMConfig.provider || 'OpenAI-Compatible',
    model: config.model || serverLLMConfig.model || 'Not set',
  };

  useEffect(() => {
    const onUnauthorized = () => {
      setCurrentUser(null);
      setDocuments([]);
      setSelectedDocId('');
      setPendingPrompt('');
      setIsProfileOpen(false);
    };
    window.addEventListener('studymate:unauthorized', onUnauthorized);
    return () => window.removeEventListener('studymate:unauthorized', onUnauthorized);
  }, []);

  useEffect(() => {
    if (!currentUser) {
      setDocuments([]);
      return;
    }
    if (!currentUser.token) {
      if (currentUser.id === 'usr_guest_demo') {
        loginAsGuest().then(setCurrentUser);
      } else {
        logoutUser();
        setCurrentUser(null);
      }
      return;
    }

    let cancelled = false;
    verifySession().then((verified) => {
      if (cancelled) return;
      if (!verified) {
        setCurrentUser(null);
        return;
      }
      getDocuments().then((docs) => {
        if (!cancelled) setDocuments(docs);
      });
    });

    return () => {
      cancelled = true;
    };
  }, [currentUser?.id, currentUser?.token]);

  const handleLoginSuccess = (user) => {
    setCurrentUser(user);
    setActiveTab('chat');
  };

  const handleLogout = () => {
    logoutUser();
    setCurrentUser(null);
    setSelectedDocId('');
    setPendingPrompt('');
    setIsProfileOpen(false);
  };

  const handleSelectDocForChat = (docId) => {
    setSelectedDocId(docId || '');
    setActiveTab('chat');
  };

  const handleAskTutorForWeakness = (subject, topic) => {
    setPendingPrompt(`Explain ${topic} in ${subject} with an intuitive analogy and practice example.`);
    setActiveTab('chat');
  };

  const handleOpenQuizFromChat = (quizObj) => {
    setPendingQuiz(quizObj);
    setActiveTab('quiz');
  };

  const handleOpenPlanFromChat = (planObj) => {
    setPendingPlan(planObj);
    setActiveTab('planner');
  };

  if (!currentUser) {
    return <AuthPage onLoginSuccess={handleLoginSuccess} />;
  }

  return (
    <div className="min-h-screen bg-desk-900 text-ink-primary flex flex-col md:flex-row selection:bg-accent/30 selection:text-ink-primary">
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
        onOpenProfile={() => setIsProfileOpen(true)}
        llmStatus={effectiveLLMStatus}
        currentUser={currentUser}
        onLogout={handleLogout}
      />

      <main className="flex-1 min-w-0 overflow-x-hidden">
        {activeTab === 'chat' && (
          <CoordinatorChat
            documents={documents}
            initialDocId={selectedDocId}
            pendingPrompt={pendingPrompt}
            onConsumePendingPrompt={() => setPendingPrompt('')}
            onOpenQuiz={handleOpenQuizFromChat}
            onOpenPlan={handleOpenPlanFromChat}
          />
        )}
        {activeTab === 'documents' && (
          <DocumentManager
            documents={documents}
            setDocuments={setDocuments}
            onSelectDocForChat={handleSelectDocForChat}
          />
        )}
        {activeTab === 'planner' && (
          <StudyPlannerView
            initialPlan={pendingPlan}
            onConsumeInitialPlan={() => setPendingPlan(null)}
          />
        )}
        {activeTab === 'quiz' && (
          <QuizArena
            initialQuiz={pendingQuiz}
            onConsumeInitialQuiz={() => setPendingQuiz(null)}
          />
        )}
        {activeTab === 'progress' && (
          <ProgressDashboard onAskTutorForWeakness={handleAskTutorForWeakness} />
        )}
      </main>

      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onConfigSaved={(newCfg) => setConfig(newCfg)}
      />

      <ProfileModal
        isOpen={isProfileOpen}
        onClose={() => setIsProfileOpen(false)}
        currentUser={currentUser}
        onUserUpdated={(updatedUser) => setCurrentUser(updatedUser)}
      />
    </div>
  );
}
