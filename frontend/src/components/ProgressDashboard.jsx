import React, { useState, useEffect } from 'react';
import {
  BotIcon,
  ArrowUpRightIcon,
} from './Icons';
import { getProgressData } from '../services/api';

export default function ProgressDashboard({ onAskTutorForWeakness }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    getProgressData()
      .then(setData)
      .catch((err) => setError(err?.message || 'Unable to load learning analytics'));
  }, []);

  if (error) {
    return (
      <div className="max-w-3xl mx-auto p-8 text-center text-semantic-negative text-sm">
        {error}
      </div>
    );
  }

  if (!data) {
    return (
      <div className="p-12 text-center text-sm text-ink-secondary">
        Loading progress metrics
      </div>
    );
  }

  const sortedSubjects =
    data.subjectMastery && data.subjectMastery.length > 0
      ? [...data.subjectMastery].sort((a, b) => a.mastery - b.mastery)
      : [];

  const weakestSubject = sortedSubjects[0] || null;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-desk-enter">
      {/* Header */}
      <div className="border-b border-hairline pb-5">
        <h1 className="text-2xl sm:text-3xl font-medium text-ink-primary tracking-tight">
          Progress
        </h1>
        <p className="text-sm text-ink-secondary mt-1">
          Subject mastery, quiz retention, and focus hours
        </p>
      </div>

      {/* Compact Stat Row (numbers only) */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-2">
          <div className="text-xs text-ink-secondary">Study streak</div>
          <div className="text-3xl font-medium font-mono tabular-nums text-ink-primary leading-none">
            {data.streakDays} {data.streakDays === 1 ? 'day' : 'days'}
          </div>
        </div>

        <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-2">
          <div className="text-xs text-ink-secondary">Quizzes taken</div>
          <div className="text-3xl font-medium font-mono tabular-nums text-ink-primary leading-none">
            {data.totalQuizzesTaken}
          </div>
        </div>

        <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-2">
          <div className="text-xs text-ink-secondary">Average score</div>
          <div className="text-3xl font-medium font-mono tabular-nums text-accent leading-none">
            {data.averageScore}%
          </div>
        </div>

        <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-2">
          <div className="text-xs text-ink-secondary">Focus hours</div>
          <div className="text-3xl font-medium font-mono tabular-nums text-ink-primary leading-none">
            {data.studyHoursCompleted}h
          </div>
        </div>
      </div>

      {/* Main Grid: Wide Mastery Chart + Narrower Recommendations & Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Main Subject Mastery Comparison */}
        <div className="lg:col-span-8 bg-desk-800 border border-hairline rounded-2xl p-6 space-y-5">
          <div className="flex items-center justify-between border-b border-hairline pb-4">
            <div>
              <h2 className="text-base font-medium text-ink-primary">Subject mastery</h2>
              <p className="text-xs text-ink-muted mt-0.5">
                Lowest mastery subject is highlighted for review
              </p>
            </div>
            <span className="text-xs font-mono tabular-nums text-ink-muted">
              {data.subjectMastery.length} subjects
            </span>
          </div>

          <div className="space-y-4">
            {data.subjectMastery.length === 0 ? (
              <div className="p-8 rounded-xl bg-desk-950 border border-dashed border-hairline-strong text-center text-xs text-ink-secondary">
                No subject mastery data yet. Complete a quiz or study plan to record progress.
              </div>
            ) : (
              data.subjectMastery.map((subj, idx) => {
                const isFocus =
                  weakestSubject && subj.subject === weakestSubject.subject;

                return (
                  <div
                    key={idx}
                    className={`p-4 rounded-xl bg-desk-950 border border-hairline space-y-3 ${
                      isFocus ? 'border-l-2 border-l-accent' : ''
                    }`}
                  >
                    <div className="flex items-center justify-between gap-4 text-xs">
                      <span className="font-medium text-ink-primary">{subj.subject}</span>
                      <span
                        className={`font-mono tabular-nums font-medium ${
                          isFocus ? 'text-accent' : 'text-ink-secondary'
                        }`}
                      >
                        {subj.mastery}%
                      </span>
                    </div>

                    <div className="w-full bg-desk-800 h-2 rounded-full overflow-hidden">
                      <div
                        className={`h-full w-full origin-left rounded-full transition-transform duration-500 ease-desk ${
                          isFocus ? 'bg-accent' : 'bg-ink-secondary'
                        }`}
                        style={{
                          transform: `scaleX(${Math.max(0, Math.min(100, subj.mastery)) / 100})`,
                        }}
                      />
                    </div>

                    {subj.weakTopics?.length > 0 && (
                      <div className="flex flex-wrap items-center gap-2 pt-1 text-xs">
                        <span className="text-ink-muted">Review:</span>
                        {subj.weakTopics.map((topic, tIdx) => (
                          <button
                            key={tIdx}
                            type="button"
                            onClick={() => onAskTutorForWeakness(subj.subject, topic)}
                            className="h-7 px-2.5 rounded-md bg-desk-800 hover:bg-desk-700 border border-hairline text-ink-secondary hover:text-ink-primary transition-colors duration-150 ease-desk inline-flex items-center gap-1"
                            title="Ask Tutor for explanation"
                          >
                            <span>{topic}</span>
                            <ArrowUpRightIcon className="w-3.5 h-3.5 text-ink-muted" />
                          </button>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>

        {/* Right Column: Focus Next & Recent Activity */}
        <div className="lg:col-span-4 space-y-6">
          <div className="bg-desk-800 border border-hairline border-l-2 border-l-accent rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-medium text-ink-primary">Focus next</h3>
            {weakestSubject ? (
              <>
                <p className="text-xs text-ink-secondary leading-relaxed">
                  <span className="text-ink-primary font-medium">
                    {weakestSubject.subject}
                  </span>{' '}
                  is at{' '}
                  <span className="font-mono tabular-nums text-accent">
                    {weakestSubject.mastery}%
                  </span>{' '}
                  mastery. Start a targeted review with the tutor.
                </p>
                <button
                  type="button"
                  onClick={() =>
                    onAskTutorForWeakness(
                      weakestSubject.subject,
                      weakestSubject.weakTopics?.[0] || 'Core Concepts'
                    )
                  }
                  className="w-full h-9 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] flex items-center justify-center gap-2"
                >
                  <BotIcon className="w-4 h-4" />
                  <span>Review with Tutor</span>
                </button>
              </>
            ) : (
              <p className="text-xs text-ink-secondary leading-relaxed">
                Complete a quiz or start a conversation in Study Assistant to unlock tailored topic recommendations.
              </p>
            )}
          </div>

          <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-medium text-ink-primary">Recent activity</h3>
            <div className="divide-y divide-hairline text-xs">
              {(data.recentActivities || []).length === 0 ? (
                <div className="py-4 text-ink-muted text-center">
                  No recent learning activity yet
                </div>
              ) : (
                data.recentActivities.map((act) => (
                  <div
                    key={act.id}
                    className="py-3 first:pt-1 last:pb-1 flex items-center justify-between gap-3"
                  >
                    <div className="min-w-0">
                      <div className="font-medium text-ink-primary truncate">
                        {act.title}
                      </div>
                      <div className="text-xs text-ink-muted mt-0.5">{act.time}</div>
                    </div>
                    {act.score && (
                      <span className="font-mono tabular-nums text-xs text-semantic-positive shrink-0">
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
