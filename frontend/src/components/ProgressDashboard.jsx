import React, { useState, useEffect } from 'react';
import { 
  TrendingUpIcon, 
  FlameIcon, 
  AwardIcon, 
  ClockIcon, 
  LightbulbIcon, 
  CheckCircleIcon, 
  BotIcon 
} from './Icons';
import { getProgressData } from '../services/api';

export default function ProgressDashboard({ onAskTutorForWeakness }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getProgressData()
      .then(setData)
      .catch((err) => setError(err?.message || 'Unable to load learning analytics.'));
  }, []);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center text-red-300 text-sm">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-12 text-center text-slate-400">
        Loading learning analytics & mastery metrics...
      </div>
    );
  }

  const weakestSubject =
    data.subjectMastery && data.subjectMastery.length > 0
      ? [...data.subjectMastery].sort((a, b) => a.mastery - b.mastery)[0]
      : null;

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Learning Analytics & Progress</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-violet-500/20 text-violet-300 border border-violet-500/30">
              Progress Agent
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Real-time diagnostics tracking subject mastery, retention, and personalized weak-area remediation.
          </p>
        </div>
      </div>

      {/* KPI Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        {/* Streak */}
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-4 flex items-center space-x-3 shadow-md">
          <div className="p-3 rounded-xl bg-orange-500/20 text-orange-400 border border-orange-500/30">
            <FlameIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] uppercase font-mono tracking-wider text-slate-400">Study Streak</div>
            <div className="text-xl font-bold text-slate-100">{data.streakDays} Days 🔥</div>
          </div>
        </div>

        {/* Quizzes Taken */}
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-4 flex items-center space-x-3 shadow-md">
          <div className="p-3 rounded-xl bg-amber-500/20 text-amber-400 border border-amber-500/30">
            <CheckCircleIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] uppercase font-mono tracking-wider text-slate-400">Quizzes Taken</div>
            <div className="text-xl font-bold text-slate-100">{data.totalQuizzesTaken}</div>
          </div>
        </div>

        {/* Average Score */}
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-4 flex items-center space-x-3 shadow-md">
          <div className="p-3 rounded-xl bg-emerald-500/20 text-emerald-400 border border-emerald-500/30">
            <AwardIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] uppercase font-mono tracking-wider text-slate-400">Average Score</div>
            <div className="text-xl font-bold text-emerald-400">{data.averageScore}%</div>
          </div>
        </div>

        {/* Study Hours */}
        <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-4 flex items-center space-x-3 shadow-md">
          <div className="p-3 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
            <ClockIcon className="w-6 h-6" />
          </div>
          <div>
            <div className="text-[11px] uppercase font-mono tracking-wider text-slate-400">Focus Hours</div>
            <div className="text-xl font-bold text-slate-100">{data.studyHoursCompleted}h</div>
          </div>
        </div>
      </div>

      {/* Grid: Subject Mastery & Weak Areas vs Activity Stream */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Subject Mastery Radar / Progress Bars */}
        <div className="lg:col-span-2 bg-slate-800/60 border border-slate-700/80 rounded-2xl p-5 space-y-5">
          <div className="flex items-center justify-between border-b border-slate-700 pb-3">
            <div className="flex items-center space-x-2">
              <TrendingUpIcon className="w-5 h-5 text-violet-400" />
              <h2 className="text-sm font-semibold text-slate-100">Subject Mastery Diagnostics</h2>
            </div>
            <span className="text-xs text-slate-400">Auto-calculated by Progress Agent</span>
          </div>

          <div className="space-y-4">
            {data.subjectMastery.length === 0 ? (
              <div className="p-6 rounded-xl bg-slate-900/60 border border-dashed border-slate-800 text-center text-xs text-slate-400">
                No subject mastery data recorded yet. Complete a quiz in Quiz Arena or generate a Study Plan to track progress.
              </div>
            ) : (
              data.subjectMastery.map((subj, idx) => (
              <div key={idx} className="p-3.5 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="font-semibold text-slate-200">{subj.subject}</span>
                  <span className="font-mono font-bold text-violet-400">{subj.mastery}%</span>
                </div>

                {/* Progress Bar */}
                <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
                  <div
                    className={`h-full rounded-full transition-all duration-500 ${
                      subj.mastery >= 85
                        ? 'bg-gradient-to-r from-emerald-500 to-teal-400'
                        : subj.mastery >= 75
                        ? 'bg-gradient-to-r from-indigo-500 to-purple-500'
                        : 'bg-gradient-to-r from-amber-500 to-orange-500'
                    }`}
                    style={{ width: `${subj.mastery}%` }}
                  />
                </div>

                {/* Weak Topic Tags */}
                {subj.weakTopics?.length > 0 && (
                  <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[11px]">
                    <span className="text-slate-400">Areas to Strengthen:</span>
                    {subj.weakTopics.map((topic, tIdx) => (
                      <button
                        key={tIdx}
                        onClick={() => onAskTutorForWeakness(subj.subject, topic)}
                        className="px-2 py-0.5 rounded-md bg-red-500/10 hover:bg-red-500/20 text-red-300 border border-red-500/30 transition-colors flex items-center space-x-1"
                        title="Click to ask Tutor Agent for deep explanation"
                      >
                        <span>{topic}</span>
                        <span className="text-[10px] text-red-400">↗</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            ))
            )}
          </div>
        </div>

        {/* Right Column: Recommendations & Recent Activity */}
        <div className="space-y-6">
          {/* Recommendation Spotlight */}
          <div className="bg-gradient-to-br from-cyan-950/40 via-slate-900 to-slate-900 border border-cyan-500/30 rounded-2xl p-5 space-y-3">
            <div className="flex items-center space-x-2 text-cyan-400">
              <LightbulbIcon className="w-5 h-5" />
              <h3 className="text-sm font-bold">Recommendation Agent</h3>
            </div>
            {weakestSubject ? (
              <>
                <p className="text-xs text-slate-300 leading-relaxed">
                  Based on your recorded metrics, <strong>{weakestSubject.subject}</strong> currently stands at{' '}
                  <strong>{weakestSubject.mastery}%</strong> mastery. Ask the Tutor Agent for a targeted review.
                </p>
                <button
                  onClick={() =>
                    onAskTutorForWeakness(
                      weakestSubject.subject,
                      weakestSubject.weakTopics?.[0] || 'Core Concepts'
                    )
                  }
                  className="w-full py-2 rounded-xl bg-cyan-600 hover:bg-cyan-500 text-white text-xs font-semibold shadow-md shadow-cyan-500/20 transition-all flex items-center justify-center space-x-2"
                >
                  <BotIcon className="w-4 h-4" />
                  <span>Launch Tutor Explanation</span>
                </button>
              </>
            ) : (
              <p className="text-xs text-slate-300 leading-relaxed">
                Take a quiz in <strong>Quiz Arena</strong> or start a chat with the <strong>AI Study Assistant</strong> to unlock personalized recommendations based on your real performance.
              </p>
            )}
          </div>

          {/* Recent Activity Log */}
          <div className="bg-slate-800/60 border border-slate-700/80 rounded-2xl p-5 space-y-3">
            <h3 className="text-xs font-bold uppercase tracking-wider text-slate-400">
              Recent Learning Stream
            </h3>
            <div className="space-y-2 text-xs">
              {(data.recentActivities || []).length === 0 ? (
                <div className="p-3 rounded-xl bg-slate-900/60 border border-slate-800/80 text-slate-400 text-center">
                  No recent learning activity yet.
                </div>
              ) : (
                data.recentActivities.map((act) => (
                  <div key={act.id} className="p-2.5 rounded-xl bg-slate-900/60 border border-slate-800/80 flex items-center justify-between">
                    <div>
                      <div className="font-medium text-slate-200">{act.title}</div>
                      <div className="text-[10px] text-slate-400">{act.time}</div>
                    </div>
                    {act.score && (
                      <span className="font-mono text-emerald-400 font-bold bg-emerald-500/10 px-2 py-0.5 rounded border border-emerald-500/20">
                        {act.score}
                      </span>
                    )}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
