import React, { useState, useEffect } from 'react';
import Navbar from './components/Navbar';
import CoordinatorChat from './components/CoordinatorChat';
import DocumentManager from './components/DocumentManager';
import StudyPlannerView from './components/StudyPlannerView';
import QuizArena from './components/QuizArena';
import ProgressDashboard from './components/ProgressDashboard';
import SettingsModal from './components/SettingsModal';
import { getDocuments, getStoredConfig } from './services/api';

export default function App() {
  const [activeTab, setActiveTab] = useState('chat');
  const [documents, setDocuments] = useState([]);
  const [isSettingsOpen, setIsSettingsOpen] = useState(false);
  const [config, setConfig] = useState(getStoredConfig());

  useEffect(() => {
    getDocuments().then(setDocuments);
  }, []);

  const handleSelectDocForChat = (docId) => {
    setActiveTab('chat');
  };

  const handleAskTutorForWeakness = (subject, topic) => {
    setActiveTab('chat');
  };

  return (
    <div className="min-h-screen bg-slate-950 text-slate-100 flex flex-col selection:bg-indigo-500 selection:text-white">
      {/* Navigation Header */}
      <Navbar
        activeTab={activeTab}
        setActiveTab={setActiveTab}
        onOpenSettings={() => setIsSettingsOpen(true)}
        provider={config.provider}
      />

      {/* Main View Area */}
      <main className="flex-1 overflow-x-hidden">
        {activeTab === 'chat' && (
          <CoordinatorChat documents={documents} />
        )}
        {activeTab === 'documents' && (
          <DocumentManager
            documents={documents}
            setDocuments={setDocuments}
            onSelectDocForChat={handleSelectDocForChat}
          />
        )}
        {activeTab === 'planner' && (
          <StudyPlannerView />
        )}
        {activeTab === 'quiz' && (
          <QuizArena />
        )}
        {activeTab === 'progress' && (
          <ProgressDashboard
            onAskTutorForWeakness={handleAskTutorForWeakness}
          />
        )}
      </main>

      {/* AI Settings Modal */}
      <SettingsModal
        isOpen={isSettingsOpen}
        onClose={() => setIsSettingsOpen(false)}
        onConfigSaved={(newCfg) => setConfig(newCfg)}
      />
    </div>
  );
}
