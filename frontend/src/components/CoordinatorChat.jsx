import React, { useState, useRef, useEffect } from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import {
  CompassIcon,
  SendIcon,
  BookOpenIcon,
  CalendarIcon,
  CheckCircleIcon,
  FileTextIcon,
  LightbulbIcon,
  TrendingUpIcon,
  TrashIcon,
  LoaderIcon,
  PlusIcon,
  MessageSquareIcon,
} from './Icons';
import {
  sendCoordinatorMessage,
  getChatHistory,
  listChatSessions,
  deleteChatSession,
} from '../services/api';

const AGENT_CONFIGS = {
  COORDINATOR: {
    name: 'Coordinator',
    icon: CompassIcon,
  },
  TUTOR: {
    name: 'Tutor',
    icon: BookOpenIcon,
  },
  PLANNER: {
    name: 'Study Planner',
    icon: CalendarIcon,
  },
  QUIZ: {
    name: 'Quiz',
    icon: CheckCircleIcon,
  },
  RAG: {
    name: 'Document Retrieval',
    icon: FileTextIcon,
  },
  RECOMMENDATION: {
    name: 'Recommendations',
    icon: LightbulbIcon,
  },
  PROGRESS: {
    name: 'Progress',
    icon: TrendingUpIcon,
  },
};

const createWelcomeMessage = () => ({
  id: 'welcome-1',
  role: 'assistant',
  agent: 'COORDINATOR',
  delegatedTo: 'TUTOR',
  delegationReason: 'Overview',
  content: `### Study Assistant

Ask a question or pick one of the prompts below. Requests route automatically to the right specialist:

- **Tutor**: step-by-step concept breakdowns and analogies
- **Study Planner**: revision schedules built around your exam dates
- **Quiz**: practice questions with instant feedback
- **Document Retrieval**: answers grounded in your uploaded PDFs
- **Progress**: weak-topic review and next study recommendations`,
  timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
});

export default function CoordinatorChat({
  documents = [],
  initialDocId = '',
  pendingPrompt = '',
  onConsumePendingPrompt,
}) {
  const [sessions, setSessions] = useState([]);
  const [activeSessionId, setActiveSessionId] = useState(null);
  const [messages, setMessages] = useState([createWelcomeMessage()]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [loadingSession, setLoadingSession] = useState(false);
  const [selectedDocId, setSelectedDocId] = useState(initialDocId);
  const messagesEndRef = useRef(null);
  const inputRef = useRef(null);

  const loadSessionMessages = async (sessionId) => {
    setActiveSessionId(sessionId);
    if (!sessionId) {
      setMessages([createWelcomeMessage()]);
      return;
    }
    setLoadingSession(true);
    try {
      const history = await getChatHistory(sessionId);
      if (Array.isArray(history) && history.length > 0) {
        setMessages([createWelcomeMessage(), ...history]);
      } else {
        setMessages([createWelcomeMessage()]);
      }
    } finally {
      setLoadingSession(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    listChatSessions().then((loadedSessions) => {
      if (cancelled) return;
      if (Array.isArray(loadedSessions) && loadedSessions.length > 0) {
        setSessions(loadedSessions);
        if (!pendingPrompt && !initialDocId) {
          loadSessionMessages(loadedSessions[0].id);
        }
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (initialDocId) {
      setSelectedDocId(initialDocId);
      setActiveSessionId(null);
      setMessages([createWelcomeMessage()]);
    }
  }, [initialDocId]);

  useEffect(() => {
    if (pendingPrompt) {
      setActiveSessionId(null);
      setMessages([createWelcomeMessage()]);
      setInput(pendingPrompt);
      onConsumePendingPrompt?.();
      inputRef.current?.focus();
    }
  }, [pendingPrompt, onConsumePendingPrompt]);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  };

  useEffect(() => {
    scrollToBottom();
  }, [messages, loading]);

  const handleNewChat = () => {
    if (loading) return;
    setActiveSessionId(null);
    setMessages([createWelcomeMessage()]);
    setInput('');
    inputRef.current?.focus();
  };

  const handleDeleteSession = async (sessionId, e) => {
    e?.stopPropagation();
    if (!sessionId) return;
    if (!window.confirm('Delete this chat session?')) return;
    await deleteChatSession(sessionId);
    const remaining = sessions.filter((s) => s.id !== sessionId);
    setSessions(remaining);
    if (activeSessionId === sessionId) {
      if (remaining.length > 0) {
        loadSessionMessages(remaining[0].id);
      } else {
        setActiveSessionId(null);
        setMessages([createWelcomeMessage()]);
      }
    }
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

    const historyForRequest = messages.filter((m) => m.id !== 'welcome-1');
    setMessages((prev) => [...prev, userMsg]);
    setInput('');
    setLoading(true);

    try {
      const response = await sendCoordinatorMessage(
        textToSend,
        historyForRequest,
        selectedDocId,
        activeSessionId
      );

      if (response?.sessionId) {
        setActiveSessionId(response.sessionId);
      }
      if (response?.session) {
        setSessions((prev) => {
          const without = prev.filter((s) => s.id !== response.session.id);
          return [response.session, ...without];
        });
      } else {
        listChatSessions().then((fresh) => {
          if (Array.isArray(fresh)) setSessions(fresh);
        });
      }

      const assistantMsg = {
        id: 'assistant_' + Date.now(),
        role: 'assistant',
        agent: 'COORDINATOR',
        delegatedTo: response?.agent || 'TUTOR',
        delegationReason: response?.delegationReason || 'Processed query',
        coordinatorNote: response?.coordinatorNote,
        content:
          response?.content ||
          'No response content was returned. Check your AI settings and try again.',
        timestamp:
          response?.timestamp ||
          new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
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
          delegationReason: 'Request failed',
          content: `**Unable to generate an answer**\n\n${
            err?.message ||
            'Check your .env LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL configuration or open Settings.'
          }`,
          timestamp: new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }),
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const samplePrompts = [
    { label: 'Explain Dijkstra Algorithm with an analogy', icon: BookOpenIcon, tag: 'Tutor' },
    { label: 'Create a 14-day study schedule for Finals', icon: CalendarIcon, tag: 'Planner' },
    { label: 'Quiz me on Operating System Deadlocks', icon: CheckCircleIcon, tag: 'Quiz' },
    { label: 'Summarize key points from my uploaded PDF', icon: FileTextIcon, tag: 'Documents' },
  ];

  const activeSession = sessions.find((s) => s.id === activeSessionId) || null;

  return (
    <div className="flex h-[calc(100vh-6rem)] md:h-screen max-w-[1440px] mx-auto">
      {/* Desktop Chat History Rail */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 border-r border-hairline bg-desk-950/60 p-4 gap-3">
        <button
          type="button"
          onClick={handleNewChat}
          disabled={loading}
          className="w-full h-9 px-3 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top flex items-center justify-center gap-2 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] disabled:opacity-50"
        >
          <PlusIcon className="w-4 h-4" />
          <span>New chat</span>
        </button>

        <div className="mt-2 px-2 text-xs text-ink-muted">Chats</div>

        <div className="flex-1 overflow-y-auto space-y-1 pr-0.5">
          {activeSessionId === null && (
            <div className="h-9 px-2.5 rounded-lg bg-desk-700 border-l-2 border-accent shadow-inset-top flex items-center gap-2 text-xs text-ink-primary font-medium">
              <MessageSquareIcon className="w-3.5 h-3.5 text-accent shrink-0" />
              <span className="truncate">New chat</span>
            </div>
          )}

          {sessions.length === 0 && activeSessionId !== null ? (
            <div className="px-2 py-3 text-xs text-ink-muted">No saved chats yet</div>
          ) : (
            sessions.map((session) => {
              const isSelected = activeSessionId === session.id;
              return (
                <div
                  key={session.id}
                  onClick={() => loadSessionMessages(session.id)}
                  role="button"
                  tabIndex={0}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' || e.key === ' ') {
                      e.preventDefault();
                      loadSessionMessages(session.id);
                    }
                  }}
                  className={`group h-9 px-2.5 rounded-lg flex items-center justify-between gap-2 text-xs cursor-pointer border-l-2 transition-colors duration-150 ease-desk ${
                    isSelected
                      ? 'bg-desk-700 text-ink-primary font-medium border-accent shadow-inset-top'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-desk-800 border-transparent'
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <MessageSquareIcon
                      className={`w-3.5 h-3.5 shrink-0 ${
                        isSelected ? 'text-accent' : 'text-ink-muted'
                      }`}
                    />
                    <span className="truncate">{session.title}</span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => handleDeleteSession(session.id, e)}
                    className="opacity-0 group-hover:opacity-100 focus:opacity-100 w-6 h-6 rounded flex items-center justify-center text-ink-muted hover:text-semantic-negative transition-colors duration-150 ease-desk shrink-0"
                    title="Delete chat"
                    aria-label={`Delete ${session.title}`}
                  >
                    <TrashIcon className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })
          )}
        </div>
      </aside>

      {/* Active Conversation Column */}
      <div className="flex-1 min-w-0 flex flex-col px-4 sm:px-8 py-4 sm:py-6">
        {/* Header Bar */}
        <div className="flex flex-wrap items-center justify-between gap-3 pb-4 mb-4 border-b border-hairline">
          <div className="min-w-0">
            <h1 className="text-xl font-medium text-ink-primary tracking-tight truncate">
              {activeSession ? activeSession.title : 'Study Assistant'}
            </h1>
            <p className="text-xs text-ink-secondary mt-0.5">
              Routes questions to tutor, planner, quiz, or indexed documents
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2 text-xs">
            <button
              type="button"
              onClick={handleNewChat}
              disabled={loading}
              className="lg:hidden h-9 px-3 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium inline-flex items-center gap-1.5 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
            >
              <PlusIcon className="w-3.5 h-3.5" />
              <span>New chat</span>
            </button>

            {sessions.length > 0 && (
              <select
                aria-label="Switch chat session"
                value={activeSessionId || ''}
                onChange={(e) => loadSessionMessages(e.target.value || null)}
                className="lg:hidden bg-desk-950 border border-hairline focus:border-accent rounded-lg px-2.5 py-2 text-xs leading-4 text-ink-primary max-w-[160px] focus:outline-none"
              >
                <option value="">New chat</option>
                {sessions.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.title}
                  </option>
                ))}
              </select>
            )}

            <FileTextIcon className="w-4 h-4 text-ink-muted hidden sm:block" />
            <label htmlFor="rag-doc-select" className="text-ink-secondary hidden sm:inline">
              Document context
            </label>
            <select
              id="rag-doc-select"
              value={selectedDocId}
              onChange={(e) => setSelectedDocId(e.target.value)}
              className="bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 py-2 text-xs leading-4 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
            >
              <option value="">General knowledge</option>
              {documents.map((doc) => (
                <option key={doc.id} value={doc.id}>
                  {doc.name} ({doc.chunksCount} chunks)
                </option>
              ))}
            </select>

            {activeSessionId && (
              <button
                type="button"
                onClick={(e) => handleDeleteSession(activeSessionId, e)}
                className="w-9 h-9 rounded-lg bg-desk-800 border border-hairline text-ink-muted hover:text-semantic-negative hover:border-hairline-strong flex items-center justify-center transition-colors duration-150 ease-desk"
                title="Delete current chat"
              >
                <TrashIcon className="w-4 h-4" />
              </button>
            )}
          </div>
        </div>

        {/* Messages Area */}
        <div className="flex-1 overflow-y-auto space-y-5 pr-1">
          {loadingSession ? (
            <div className="py-12 flex items-center justify-center gap-2 text-xs text-ink-secondary">
              <LoaderIcon className="w-4 h-4 text-accent animate-spin" />
              <span>Loading conversation</span>
            </div>
          ) : (
            messages.map((msg) => {
              const isUser = msg.role === 'user';
              const delegatedAgent = AGENT_CONFIGS[msg.delegatedTo] || AGENT_CONFIGS.TUTOR;
              const AgentIcon = delegatedAgent.icon;

              return (
                <div
                  key={msg.id}
                  className={`flex flex-col ${isUser ? 'items-end' : 'items-start'}`}
                >
                  {!isUser && msg.delegatedTo && (
                    <div className="flex items-center gap-2 mb-1.5 text-xs text-ink-muted">
                      <AgentIcon className="w-3.5 h-3.5 text-accent" />
                      <span className="font-mono text-ink-secondary">{delegatedAgent.name}</span>
                      {msg.delegationReason && (
                        <span className="hidden sm:inline text-ink-muted">
                          · {msg.delegationReason}
                        </span>
                      )}
                    </div>
                  )}

                  <div
                    className={`rounded-2xl p-4 sm:p-5 ${
                      isUser
                        ? 'max-w-2xl bg-desk-700 border border-hairline-strong text-ink-primary rounded-br-sm'
                        : 'max-w-3xl bg-desk-800 border border-hairline border-l-2 border-l-accent text-ink-primary rounded-bl-sm'
                    }`}
                  >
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
                            h1: ({ children }) => (
                              <h1 className="text-lg font-medium text-ink-primary mt-2 mb-1">
                                {children}
                              </h1>
                            ),
                            h2: ({ children }) => (
                              <h2 className="text-base font-medium text-ink-primary mt-2 mb-1">
                                {children}
                              </h2>
                            ),
                            h3: ({ children }) => (
                              <h3 className="text-sm font-medium text-ink-primary mt-2 mb-1">
                                {children}
                              </h3>
                            ),
                            p: ({ children }) => (
                              <p className="text-ink-primary leading-relaxed my-1.5">{children}</p>
                            ),
                            ul: ({ children }) => (
                              <ul className="list-disc pl-5 space-y-1 text-ink-secondary my-1.5">
                                {children}
                              </ul>
                            ),
                            ol: ({ children }) => (
                              <ol className="list-decimal pl-5 space-y-1 text-ink-secondary my-1.5">
                                {children}
                              </ol>
                            ),
                            li: ({ children }) => <li className="leading-relaxed">{children}</li>,
                            blockquote: ({ children }) => (
                              <blockquote className="border-l-2 border-accent bg-desk-950 px-3.5 py-2 rounded-r-lg text-ink-secondary my-2">
                                {children}
                              </blockquote>
                            ),
                            table: ({ children }) => (
                              <div className="overflow-x-auto my-2 rounded-xl border border-hairline">
                                <table className="w-full text-xs text-left border-collapse">
                                  {children}
                                </table>
                              </div>
                            ),
                            thead: ({ children }) => (
                              <thead className="bg-desk-950 text-ink-secondary">{children}</thead>
                            ),
                            th: ({ children }) => (
                              <th className="px-3 py-2 font-medium border-b border-hairline">
                                {children}
                              </th>
                            ),
                            td: ({ children }) => (
                              <td className="px-3 py-2 border-b border-hairline text-ink-secondary">
                                {children}
                              </td>
                            ),
                            code: ({ inline, className, children, ...props }) =>
                              inline ? (
                                <code
                                  className="px-1.5 py-0.5 rounded bg-desk-950 text-accent font-mono text-xs"
                                  {...props}
                                >
                                  {children}
                                </code>
                              ) : (
                                <pre className="bg-desk-950 border border-hairline rounded-xl p-3.5 overflow-x-auto my-2">
                                  <code
                                    className={`text-xs font-mono text-ink-primary ${className || ''}`}
                                    {...props}
                                  >
                                    {children}
                                  </code>
                                </pre>
                              ),
                            a: ({ href, children }) => (
                              <a
                                href={href}
                                target="_blank"
                                rel="noreferrer"
                                className="text-accent underline hover:text-accent-hover"
                              >
                                {children}
                              </a>
                            ),
                          }}
                        >
                          {msg.content}
                        </ReactMarkdown>
                      </div>
                    )}

                    <div className="mt-3 pt-2 border-t border-hairline flex items-center justify-between text-xs text-ink-muted font-mono tabular-nums">
                      <span>{msg.timestamp}</span>
                      {msg.documentId && (
                        <span className="text-accent flex items-center gap-1.5">
                          <FileTextIcon className="w-3.5 h-3.5" />
                          <span>Grounded in document</span>
                        </span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })
          )}

          {loading && (
            <div className="flex flex-col items-start">
              <div className="bg-desk-800 border border-hairline rounded-2xl rounded-bl-sm px-4 py-3 flex items-center gap-2.5 text-xs text-ink-secondary">
                <LoaderIcon className="w-4 h-4 text-accent animate-spin" />
                <span>Preparing response</span>
              </div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>

        {/* Suggested Prompts */}
        {messages.length <= 2 && !loadingSession && (
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 my-3">
            {samplePrompts.map((p, i) => {
              const PromptIcon = p.icon;
              return (
                <button
                  key={i}
                  type="button"
                  onClick={() => handleSend(p.label)}
                  className="flex items-center justify-between gap-3 p-3 bg-desk-800 hover:bg-desk-700 border border-hairline rounded-xl text-left text-xs text-ink-primary transition-colors duration-150 ease-desk"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <PromptIcon className="w-4 h-4 text-ink-muted shrink-0" />
                    <span className="font-medium truncate">{p.label}</span>
                  </div>
                  <span className="text-xs font-mono text-ink-muted shrink-0">
                    {p.tag}
                  </span>
                </button>
              );
            })}
          </div>
        )}

        {/* Composer */}
        <form
          onSubmit={(e) => {
            e.preventDefault();
            handleSend();
          }}
          className="mt-2 flex items-center gap-2 bg-desk-950 border border-hairline focus-within:border-accent rounded-xl p-1.5 transition-colors duration-150 ease-desk"
        >
          <input
            ref={inputRef}
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            placeholder={
              selectedDocId
                ? 'Ask a question from the selected document'
                : 'Ask a study question, request a schedule, or start a quiz'
            }
            className="flex-1 bg-transparent px-3 py-2 text-sm text-ink-primary placeholder-ink-muted focus:outline-none"
            disabled={loading}
          />

          <button
            type="submit"
            disabled={!input.trim() || loading}
            aria-label="Send message"
            className="w-9 h-9 rounded-lg bg-ink-primary hover:bg-white text-desk-950 flex items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
          >
            <SendIcon className="w-4 h-4" />
          </button>
        </form>
      </div>
    </div>
  );
}
