import React from 'react';
import { 
  BotIcon, 
  SparklesIcon, 
  BookOpenIcon, 
  CalendarIcon, 
  FileTextIcon, 
  CheckCircleIcon, 
  TrendingUpIcon, 
  SettingsIcon,
  LogOutIcon,
  UserIcon
} from './Icons';

export default function Navbar({
  activeTab,
  setActiveTab,
  onOpenSettings,
  onOpenProfile,
  llmStatus,
  currentUser,
  onLogout,
}) {
  const navItems = [
    { id: 'chat', label: 'AI Study Assistant', icon: BotIcon, badge: 'Multi-Agent' },
    { id: 'documents', label: 'RAG Documents', icon: FileTextIcon, badge: 'Vector' },
    { id: 'planner', label: 'Study Planner', icon: CalendarIcon },
    { id: 'quiz', label: 'Quiz Arena', icon: CheckCircleIcon, badge: 'Tests' },
    { id: 'progress', label: 'Analytics & Mastery', icon: TrendingUpIcon },
  ];

  return (
    <header className="sticky top-0 z-40 w-full border-b border-slate-800 bg-slate-900/80 backdrop-blur-md">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-16 flex items-center justify-between">
        {/* Brand Logo */}
        <div className="flex items-center space-x-3 cursor-pointer" onClick={() => setActiveTab('chat')}>
          <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-indigo-600 via-purple-600 to-pink-500 flex items-center justify-center shadow-lg shadow-indigo-500/25">
            <SparklesIcon className="w-6 h-6 text-white animate-pulse-subtle" />
          </div>
          <div>
            <div className="flex items-center space-x-2">
              <span className="font-extrabold text-xl tracking-tight bg-clip-text text-transparent bg-gradient-to-r from-white via-slate-100 to-indigo-300">
                StudyMate<span className="text-indigo-400">.AI</span>
              </span>
              <span className="px-2 py-0.5 text-[10px] font-semibold bg-indigo-500/20 text-indigo-300 border border-indigo-500/30 rounded-full">
                Multi-Agent RAG
              </span>
            </div>
            <p className="text-[11px] text-slate-400 hidden sm:block">Virtual Personalized Learning Assistant</p>
          </div>
        </div>

        {/* Navigation Tabs */}
        <nav className="hidden md:flex items-center space-x-1 bg-slate-950/60 p-1 rounded-xl border border-slate-800/80">
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                onClick={() => setActiveTab(item.id)}
                className={`flex items-center space-x-2 px-3.5 py-1.5 rounded-lg text-xs font-medium transition-all duration-200 ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-600 to-purple-600 text-white shadow-md shadow-indigo-500/20 font-semibold'
                    : 'text-slate-400 hover:text-slate-200 hover:bg-slate-800/50'
                }`}
              >
                <Icon className={`w-4 h-4 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                <span>{item.label}</span>
                {item.badge && (
                  <span className={`text-[9px] px-1.5 py-0.2 rounded font-mono ${
                    isActive ? 'bg-white/20 text-white' : 'bg-slate-800 text-slate-400'
                  }`}>
                    {item.badge}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        {/* Actions & Settings */}
        <div className="flex items-center space-x-2.5 sm:space-x-3">
          <button
            type="button"
            onClick={onOpenSettings}
            className="hidden lg:flex items-center space-x-2 px-2.5 py-1 rounded-full bg-slate-800/60 border border-slate-700/60 hover:border-slate-600 text-xs transition-colors"
            title="View LLM configuration"
          >
            <span
              className={`w-2 h-2 rounded-full ${
                llmStatus?.configured ? 'bg-emerald-400 animate-ping' : 'bg-amber-400'
              }`}
            ></span>
            <span className="text-slate-300 font-mono text-[11px] max-w-[200px] truncate">
              {llmStatus?.configured
                ? `${llmStatus.provider} • ${llmStatus.model}`
                : 'LLM Key Needed (.env)'}
            </span>
          </button>

          <button
            onClick={onOpenSettings}
            className="p-2 rounded-lg bg-slate-800/80 border border-slate-700/80 text-slate-300 hover:text-white hover:bg-slate-700/80 transition-colors"
            title="Configure AI Models & Keys"
          >
            <SettingsIcon className="w-4 h-4 sm:w-5 sm:h-5" />
          </button>

          {/* Student Profile Pill */}
          {currentUser && (
            <div className="flex items-center space-x-2 pl-1 sm:pl-2 border-l border-slate-800">
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex items-center space-x-2 rounded-xl p-1 pr-2 hover:bg-slate-800/70 transition-colors text-left"
                title="Edit Profile & Change Password"
              >
                <div
                  className={`w-8 h-8 rounded-xl bg-gradient-to-tr ${currentUser.avatarBg || 'from-indigo-600 to-purple-600'} flex items-center justify-center font-bold text-xs text-white shadow-md shadow-indigo-500/20`}
                >
                  {currentUser.initials || currentUser.name?.slice(0, 2).toUpperCase() || 'ST'}
                </div>

                <div className="hidden sm:block text-left">
                  <div className="text-xs font-semibold text-slate-200 leading-tight flex items-center gap-1.5">
                    <span className="truncate max-w-[110px]">{currentUser.name}</span>
                  </div>
                  <div className="text-[10px] text-slate-400 truncate max-w-[120px]">
                    {currentUser.targetExam || 'Student'}
                  </div>
                </div>
              </button>

              <button
                onClick={onLogout}
                className="p-2 rounded-lg bg-red-500/10 hover:bg-red-500/20 text-red-400 border border-red-500/20 hover:border-red-500/40 transition-colors"
                title="Log out"
              >
                <LogOutIcon className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </div>

      {/* Mobile Navigation Row */}
      <div className="md:hidden flex overflow-x-auto px-4 py-2 border-t border-slate-800 bg-slate-950/40 space-x-2 no-scrollbar">
        {navItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeTab === item.id;
          return (
            <button
              key={item.id}
              onClick={() => setActiveTab(item.id)}
              className={`flex items-center space-x-1.5 whitespace-nowrap px-3 py-1 rounded-md text-xs ${
                isActive ? 'bg-indigo-600 text-white font-medium' : 'text-slate-400'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{item.label}</span>
            </button>
          );
        })}
      </div>
    </header>
  );
}
