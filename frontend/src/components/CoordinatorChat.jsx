import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import { 
  BotIcon, 
  SendIcon, 
  SparklesIcon, 
  BookOpenIcon, 
  CalendarIcon, 
  CheckCircleIcon, 
  FileTextIcon, 
  LightbulbIcon, 
  TrendingUpIcon, 
  RefreshCwIcon,
  TrashIcon
} from './Icons';
import { sendCoordinatorMessage, getChatHistory, clearChatHistory } from '../services/api';

const AGENT_CONFIGS = {
  COORDINATOR: {
    name: 'AI Coordinator',
    color: 'border-purple-500/40 bg-purple-500/10 text-purple-300',
    badgeBg: 'bg-purple-500/20 text-purple-300 border-purple-500/30',
    icon: SparklesIcon,
    description: 'Analyzing request intent and orchestrating specialized agents',
  },
  TUTOR: {
    name: 'Tutor Agent',
    color: 'border-blue-500/40 bg-blue-500/10 text-blue-300',
    badgeBg: 'bg-blue-500/20 text-blue-300 border-blue-500/30',
    icon: BookOpenIcon,
    description: 'Explaining concepts, clearing doubts & intuitive breakdowns',
  },
  PLANNER: {
    name: 'Study Planner Agent',
    color: 'border-emerald-500/40 bg-emerald-500/10 text-emerald-300',
    badgeBg: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/30',
    icon: CalendarIcon,
    description: 'Creating customized timetables & revision schedules',
  },
  QUIZ: {
    name: 'Quiz Agent',
    color: 'border-amber-500/40 bg-amber-500/10 text-amber-300',
    badgeBg: 'bg-amber-500/20 text-amber-300 border-amber-500/30',
    icon: CheckCircleIcon,
    description: 'Generating practice challenges & evaluating retention',
  },
  RAG: {
    name: 'PDF / RAG Agent',
    color: 'border-pink-500/40 bg-pink-500/10 text-pink-300',
    badgeBg: 'bg-pink-500/20 text-pink-300 border-pink-500/30',
    icon: FileTextIcon,
    description: 'Retrieving context from uploaded notes and textbooks',
  },
  RECOMMENDATION: {
    name: 'Recommendation Agent',
    color: 'border-cyan-500/40 bg-cyan-500/10 text-cyan-300',
    badgeBg: 'bg-cyan-500/20 text-cyan-300 border-cyan-500/30',
    icon: LightbulbIcon,
    description: 'Suggesting external papers, videos, and next topics',
  },
  PROGRESS: {
    name: 'Progress Agent',
    color: 'border-violet-500/40 bg-violet-500/10 text-violet-300',
    badgeBg: 'bg-violet-500/20 text-violet-300 border-violet-500/30',
    icon: TrendingUpIcon,
    description: 'Monitoring academic performance and weak areas',
  }
};

const WELCOME_MESSAGE = {
  id: 'welcome-1',
  role: 'assistant',
  agent: 'COORDINATOR',
  delegatedTo: 'TUTOR',
  delegationReason: 'Welcome & System Overview',
  content: `### Welcome to StudyMate AI! 🎓

I am your **AI Coordinator**. Tell me what you're working on today, and I'll delegate tasks to our specialized agents:

- 🧠 **Tutor Agent**: Ask conceptual doubts or request step-by-step intuition
- 📅 **Study Planner Agent**: Request study schedules for exams or homework
- 🎯 **Quiz Agent**: Test your active recall with custom quizzes
- 📄 **PDF / RAG Agent**: Upload materials and ask questions based strictly on your documents
- 💡 **Recommendation Agent**: Find high-yield videos, references, and practice sets
- 📈 **Progress Agent**: Review mastery trends and identify weak areas

*Try one of the quick suggestions below or type your own question!*`,
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
};

export default function CoordinatorChat({
  documents = [],
  initialDocId = '',
  pendingPrompt = '',
  onConsumePendingPrompt,
}) {
  const [messages, setMessages] = useState([WELCOME_MESSAGE]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const messagesEndRef = useRef(null);

  useEffect(() => {
    if (initialDocId) {
      setSelectedDocId(initialDocId);
    }
  }, [initialDocId]);

  useEffect(() => {
    if (pendingPrompt) {
      setInput(pendingPrompt);
      onConsumePendingPrompt?.();
    }
  }, [pendingPrompt, onConsumePendingPrompt]);

  useEffect(() => {
    getChatHistory().then((history) => {
      if (Array.isArray(history) && history.length > 0) {
        setMessages([WELCOME_MESSAGE, ...history]);
      }
    });
  }, []);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleClearHistory = async () => {
    if (!window.confirm('Clear your saved chat history?')) return;
    await clearChatHistory();
    setMessages([WELCOME_MESSAGE]);
  };

  const handleSend = async (customText = null) => {
    const textToSend = customText || input;
    if (!textToSend.trim() || loading) return;

    const userMsg = {
      id: 'user_' + Date.now(),
      role: 'user',
      content: textToSend.trim(),
      timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      documentId: selectedDocId || null,
    };

    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await sendCoordinatorMessage(textToSend, messages, selectedDocId);

      const assistantMsg = {
        id: 'assistant_' + Date.now(),
        role: 'assistant',
        agent: 'COORDINATOR',
        delegatedTo: response?.agent || 'TUTOR',
        delegationReason: response?.delegationReason || 'Processed query',
        coordinatorNote: response?.coordinatorNote,
        content: response?.content || 'No response content was returned. Please check your AI settings or try again.',
        timestamp: response?.timestamp || new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
      };

      setMessages((prev) => [...prev, assistantMsg]);
    } catch (err) {
      setMessages((prev) => [
        ...prev,
        {
          id: 'err_' + Date.now(),
          role: 'assistant',
          agent: 'COORDINATOR',
          delegatedTo: 'COORDINATOR',
          delegationReason: 'LLM API Request Failed',
          content: `**Unable to generate an answer**\n\n${err?.message || 'Please check your .env LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL configuration or open Settings.'}`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        }
      ]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    { label: 'Explain Dijkstra Algorithm with an analogy', icon: '🧠', tag: 'Tutor' },
    { label: 'Create a 14-day study schedule for Finals', icon: '📅', tag: 'Planner' },
    { label: 'Quiz me on Operating System Deadlocks', icon: '🎯', tag: 'Quiz' },
    { label: 'Summarize key points from my uploaded PDF', icon: '📄', tag: 'RAG' },
  ];

  return (
    <div className="flex flex-col h-[calc(100vh-5rem)] max-w-5xl mx-auto p-2 sm:p-4">
      {/* Top Bar: Coordinator Status & RAG Document Pinning */}
      <div className="flex flex-wrap items-center justify-between gap-3 p-3 bg-slate-800/40 border border-slate-700/60 rounded-xl mb-3">
        <div className="flex items-center space-x-2">
          <div className="p-2 rounded-lg bg-purple-500/20 text-purple-400 border border-purple-500/30">
            <SparklesIcon className="w-5 h-5 animate-pulse" />
          </div>
          <div>
            <h2 className="text-sm font-semibold text-slate-100 flex items-center gap-2">
              Coordinator Routing System
              <span className="text-[10px] px-2 py-0.5 rounded-full bg-emerald-500/10 text-emerald-400 border border-emerald-500/30">
                6 Agents Active
              </span>
            </h2>
            <p className="text-xs text-slate-400">Dynamically orchestrates academic specialist agents</p>
          </div>
        </div>

        {/* Document Context Selector (RAG) & Clear History */}
        <div className="flex flex-wrap items-center gap-2 text-xs">
          <FileTextIcon className="w-4 h-4 text-pink-400" />
          <span className="text-slate-400">RAG Context:</span>
          <select
            value={selectedDocId}
            onChange={(e) => setSelectedDocId(e.target.value)}
            className="bg-slate-900 border border-slate-700 rounded-lg px-2.5 py-1 text-slate-200 focus:outline-none focus:border-indigo-500"
          >
            <option value="">None (General Knowledge)</option>
            {documents.map((doc) => (
              <option key={doc.id} value={doc.id}>
                📄 {doc.name} ({doc.chunksCount} chunks)
              </option>
            ))}
          </select>
          {messages.length > 1 && (
            <button
              onClick={handleClearHistory}
              className="p-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-400 hover:text-red-400 hover:border-red-500/40 transition-colors"
              title="Clear Chat History"
            >
              <TrashIcon className="w-3.5 h-3.5" />
            </button>
          )}
        </div>
      </div>

      {/* Messages Scroll Area */}
      <div className="flex-1 overflow-y-auto space-y-4 pr-2">
        {messages.map((msg) => {
          const isUser = msg.role === 'user';
          const delegatedAgent = AGENT_CONFIGS[msg.delegatedTo] || AGENT_CONFIGS.TUTOR;
          const AgentIcon = delegatedAgent.icon;

          return (
            <div
              key={msg.id}
              className={`flex flex-col ${isUser ? 'items-end' : 'items-start'} transition-all`}
            >
              {/* Agent Delegation Badge (if Assistant) */}
              {!isUser && msg.delegatedTo && (
                <div className="flex items-center space-x-2 mb-1 text-xs pl-1">
                  <span className="flex items-center space-x-1 text-slate-400 font-mono text-[11px]">
                    <SparklesIcon className="w-3.5 h-3.5 text-purple-400" />
                    <span>Coordinator</span>
                    <span>→</span>
                  </span>
                  <span className={`flex items-center space-x-1.5 px-2.5 py-0.5 rounded-full border text-[11px] font-medium ${delegatedAgent.badgeBg}`}>
                    <AgentIcon className="w-3.5 h-3.5" />
                    <span>{delegatedAgent.name}</span>
                  </span>
                  {msg.delegationReason && (
                    <span className="text-slate-400 text-[11px] hidden sm:inline">
                      • {msg.delegationReason}
                    </span>
                  )}
                </div>
              )}

              {/* Message Bubble */}
              <div
                className={`max-w-3xl rounded-2xl p-4 sm:p-5 shadow-md ${
                  isUser
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white rounded-br-none'
                    : 'bg-slate-800/80 border border-slate-700/80 text-slate-200 rounded-bl-none'
                }`}
              >
                {/* Content Rendering */}
                {isUser ? (
                  <div className="text-sm whitespace-pre-wrap leading-relaxed">
                    {msg.content}
                  </div>
                ) : (
                  <div className="text-sm leading-relaxed space-y-2.5">
                    <ReactMarkdown
                      remarkPlugins={[remarkGfm, remarkMath]}
                      rehypePlugins={[rehypeKatex]}
                      components={{
                        h1: ({ children }) => <h1 className="text-lg font-bold text-white mt-2 mb-1">{children}</h1>,
                        h2: ({ children }) => <h2 className="text-base font-bold text-indigo-200 mt-2 mb-1">{children}</h2>,
                        h3: ({ children }) => <h3 className="text-sm font-bold text-indigo-300 mt-2 mb-1">{children}</h3>,
                        p: ({ children }) => <p className="text-slate-200 leading-relaxed my-1.5">{children}</p>,
                        ul: ({ children }) => <ul className="list-disc pl-5 space-y-1 text-slate-200 my-1.5">{children}</ul>,
                        ol: ({ children }) => <ol className="list-decimal pl-5 space-y-1 text-slate-200 my-1.5">{children}</ol>,
                        li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                        blockquote: ({ children }) => (
                          <blockquote className="border-l-2 border-pink-500/60 bg-slate-900/60 px-3 py-2 rounded-r-lg italic text-slate-300 my-2">
                            {children}
                          </blockquote>
                        ),
                        table: ({ children }) => (
                          <div className="overflow-x-auto my-2 rounded-xl border border-slate-700/80">
                            <table className="w-full text-xs text-left border-collapse">{children}</table>
                          </div>
                        ),
                        thead: ({ children }) => <thead className="bg-slate-900/90 text-indigo-300">{children}</thead>,
                        th: ({ children }) => <th className="px-3 py-2 font-semibold border-b border-slate-700">{children}</th>,
                        td: ({ children }) => <td className="px-3 py-2 border-b border-slate-800/80 text-slate-300">{children}</td>,
                        code: ({ inline, className, children, ...props }) =>
                          inline ? (
                            <code className="px-1.5 py-0.5 rounded bg-slate-900 text-pink-300 font-mono text-xs" {...props}>
                              {children}
                            </code>
                          ) : (
                            <pre className="bg-slate-950/90 border border-slate-700/80 rounded-xl p-3 overflow-x-auto my-2">
                              <code className={`text-xs font-mono text-emerald-300 ${className || ''}`} {...props}>
                                {children}
                              </code>
                            </pre>
                          ),
                        a: ({ href, children }) => (
                          <a href={href} target="_blank" rel="noreferrer" className="text-indigo-400 underline hover:text-indigo-300">
                            {children}
                          </a>
                        ),
                      }}
                    >
                      {msg.content}
                    </ReactMarkdown>
                  </div>
                )}

                {/* Footer / Timestamp */}
                <div className="mt-3 flex items-center justify-between text-[10px] text-slate-400 border-t border-slate-700/40 pt-2">
                  <span>{msg.timestamp}</span>
                  {msg.documentId && (
                    <span className="text-pink-400 font-mono flex items-center gap-1">
                      <FileTextIcon className="w-3 h-3" /> Grounded in Document
                    </span>
                  )}
                </div>
              </div>
            </div>
          );
        })}

        {/* Loading Indicator */}
        {loading && (
          <div className="flex flex-col items-start space-y-2">
            <div className="flex items-center space-x-2 text-xs text-purple-400 font-mono">
              <SparklesIcon className="w-4 h-4 animate-spin" />
              <span>AI Coordinator is routing request to specialist agent...</span>
            </div>
            <div className="bg-slate-800/80 border border-slate-700/80 rounded-2xl rounded-bl-none p-4 flex items-center space-x-3">
              <div className="flex space-x-1.5">
                <div className="w-2.5 h-2.5 bg-indigo-500 rounded-full animate-bounce [animation-delay:-0.3s]"></div>
                <div className="w-2.5 h-2.5 bg-purple-500 rounded-full animate-bounce [animation-delay:-0.15s]"></div>
                <div className="w-2.5 h-2.5 bg-pink-500 rounded-full animate-bounce"></div>
              </div>
              <span className="text-xs text-slate-300">Synthesizing personalized response...</span>
            </div>
          </div>
        )}
        <div ref={messagesEndRef} />
      </div>

      {/* Suggested Quick Queries */}
      {messages.length <= 2 && (
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 my-3">
          {samplePrompts.map((p, i) => (
            <button
              key={i}
              onClick={() => handleSend(p.label)}
              className="flex items-center justify-between p-2.5 bg-slate-800/40 hover:bg-slate-800 border border-slate-700/60 hover:border-indigo-500/50 rounded-xl text-left text-xs text-slate-300 transition-all group"
            >
              <div className="flex items-center space-x-2">
                <span className="text-base">{p.icon}</span>
                <span className="group-hover:text-white font-medium">{p.label}</span>
              </div>
              <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-900 text-slate-400 border border-slate-700">
                {p.tag}
              </span>
            </button>
          ))}
        </div>
      )}

      {/* Chat Input Bar */}
      <div className="mt-2 relative">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="flex items-center bg-slate-800/90 border border-slate-700/80 focus-within:border-indigo-500 rounded-2xl p-1.5 shadow-xl transition-all"
        >
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              selectedDocId
                ? "Ask a question based on your selected document..."
                : "Ask any academic doubt, request a study schedule, or prompt a quiz..."
            }
            className="flex-1 bg-transparent px-4 py-2.5 text-sm text-slate-100 placeholder-slate-400 focus:outline-none"
            disabled={loading}
          />

          <button
            type="submit"
            disabled={!input.trim() || loading}
            className="p-2.5 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 text-white font-medium hover:opacity-90 disabled:opacity-40 disabled:cursor-not-allowed shadow-lg shadow-indigo-500/20 transition-all"
          >
            <SendIcon className="w-5 h-5" />
          </button>
        </form>
      </div>
    </div>
  );
}
