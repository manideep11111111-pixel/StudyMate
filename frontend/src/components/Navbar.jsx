import React from 'react';
import {
  BrandMark,
  BotIcon,
  CalendarIcon,
  FileTextIcon,
  CheckCircleIcon,
  TrendingUpIcon,
  SettingsIcon,
  LogOutIcon,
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
    { id: 'chat', label: 'Study Assistant', icon: BotIcon },
    { id: 'documents', label: 'Documents', icon: FileTextIcon },
    { id: 'planner', label: 'Study Planner', icon: CalendarIcon },
    { id: 'quiz', label: 'Quiz Arena', icon: CheckCircleIcon },
    { id: 'progress', label: 'Progress', icon: TrendingUpIcon },
  ];

  const initials =
    currentUser?.initials || currentUser?.name?.slice(0, 2).toUpperCase() || 'ST';

  return (
    <>
      {/* Desktop Sidebar */}
      <aside className="hidden md:flex md:flex-col md:w-64 md:shrink-0 md:h-screen md:sticky md:top-0 bg-desk-950 border-r border-hairline p-4 justify-between">
        <div>
          {/* Brand */}
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="w-full px-2 py-2 flex items-center gap-2.5 text-left rounded-lg hover:bg-desk-800 transition-colors duration-150 ease-desk focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
          >
            <BrandMark className="w-5 h-5 text-accent shrink-0" />
            <span className="text-base font-semibold text-ink-primary tracking-tight leading-none">
              StudyMate AI
            </span>
          </button>

          {/* Section Label */}
          <div className="mt-6 mb-2 px-2 text-xs text-ink-muted">Workspace</div>

          {/* Navigation Rows */}
          <nav className="flex flex-col gap-1" aria-label="Primary">
            {navItems.map((item) => {
              const Icon = item.icon;
              const isActive = activeTab === item.id;
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setActiveTab(item.id)}
                  className={`h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-sm transition-colors duration-150 ease-desk border-l-2 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent ${
                    isActive
                      ? 'bg-desk-700 text-ink-primary font-medium border-accent shadow-inset-top'
                      : 'text-ink-secondary hover:text-ink-primary hover:bg-desk-800 border-transparent font-normal'
                  }`}
                >
                  <span className="w-4 h-4 flex items-center justify-center shrink-0">
                    <Icon
                      className={`w-4 h-4 ${
                        isActive ? 'text-accent' : 'text-ink-muted'
                      }`}
                    />
                  </span>
                  <span className="truncate">{item.label}</span>
                </button>
              );
            })}
          </nav>
        </div>

        {/* Bottom Status & Account */}
        <div className="pt-4 border-t border-hairline space-y-2">
          <button
            type="button"
            onClick={onOpenSettings}
            className="w-full h-9 px-2.5 rounded-lg flex items-center gap-2.5 text-xs text-ink-secondary hover:text-ink-primary hover:bg-desk-800 transition-colors duration-150 ease-desk text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
            title="Configure LLM provider and model"
          >
            <span className="w-4 h-4 flex items-center justify-center shrink-0">
              <span
                className={`w-2 h-2 rounded-full ${
                  llmStatus?.configured ? 'bg-semantic-positive' : 'bg-accent'
                }`}
              />
            </span>
            <span className="font-mono text-xs truncate flex-1">
              {llmStatus?.configured
                ? `${llmStatus.provider} · ${llmStatus.model}`
                : 'Configure LLM key'}
            </span>
            <SettingsIcon className="w-4 h-4 text-ink-muted shrink-0" />
          </button>

          {currentUser && (
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={onOpenProfile}
                className="flex-1 min-w-0 flex items-center gap-2.5 p-2 rounded-lg hover:bg-desk-800 transition-colors duration-150 ease-desk text-left focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                title="Account & password"
              >
                <div className="w-8 h-8 rounded-lg bg-desk-700 border border-hairline flex items-center justify-center font-mono font-medium text-xs text-ink-primary shrink-0">
                  {initials}
                </div>
                <div className="min-w-0">
                  <div className="text-[13px] font-medium text-ink-primary leading-tight truncate">
                    {currentUser.name}
                  </div>
                  <div className="text-xs text-ink-muted truncate mt-0.5">
                    {currentUser.targetExam || 'Student'}
                  </div>
                </div>
              </button>

              <button
                type="button"
                onClick={onLogout}
                className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-semantic-negative hover:bg-desk-800 transition-colors duration-150 ease-desk shrink-0 focus:outline-none focus-visible:ring-1 focus-visible:ring-accent"
                title="Log out"
              >
                <LogOutIcon className="w-4 h-4" />
              </button>
            </div>
          )}
        </div>
      </aside>

      {/* Mobile Header & Tab Strip */}
      <header className="md:hidden sticky top-0 z-40 w-full bg-desk-950 border-b border-hairline">
        <div className="h-14 px-4 flex items-center justify-between">
          <button
            type="button"
            onClick={() => setActiveTab('chat')}
            className="flex items-center gap-2 text-left"
          >
            <BrandMark className="w-[18px] h-[18px] text-accent" />
            <span className="text-base font-semibold text-ink-primary tracking-tight">
              StudyMate AI
            </span>
          </button>

          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onOpenSettings}
              className="w-8 h-8 rounded-lg bg-desk-800 border border-hairline flex items-center justify-center text-ink-secondary hover:text-ink-primary transition-colors duration-150 ease-desk"
              title="LLM settings"
            >
              <SettingsIcon className="w-4 h-4" />
            </button>

            {currentUser && (
              <>
                <button
                  type="button"
                  onClick={onOpenProfile}
                  className="w-8 h-8 rounded-lg bg-desk-700 border border-hairline flex items-center justify-center font-mono text-xs font-medium text-ink-primary"
                  title="Account"
                >
                  {initials}
                </button>
                <button
                  type="button"
                  onClick={onLogout}
                  className="w-8 h-8 rounded-lg bg-desk-800 border border-hairline flex items-center justify-center text-ink-muted hover:text-semantic-negative transition-colors duration-150 ease-desk"
                  title="Log out"
                >
                  <LogOutIcon className="w-4 h-4" />
                </button>
              </>
            )}
          </div>
        </div>

        <nav
          className="flex overflow-x-auto px-4 pb-2.5 gap-1.5"
          aria-label="Primary mobile"
        >
          {navItems.map((item) => {
            const Icon = item.icon;
            const isActive = activeTab === item.id;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveTab(item.id)}
                className={`h-8 px-2.5 rounded-lg flex items-center gap-1.5 whitespace-nowrap text-xs transition-colors duration-150 ease-desk ${
                  isActive
                    ? 'bg-desk-700 text-ink-primary font-medium border border-hairline-strong'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                <Icon
                  className={`w-3.5 h-3.5 ${
                    isActive ? 'text-accent' : 'text-ink-muted'
                  }`}
                />
                <span>{item.label}</span>
              </button>
            );
          })}
        </nav>
      </header>
    </>
  );
}
