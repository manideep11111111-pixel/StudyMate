import React, { useState, useEffect } from 'react';
import {
  CalendarIcon,
  ClockIcon,
  PlayIcon,
  PauseIcon,
  RefreshCwIcon,
  CheckCircleIcon,
  LoaderIcon,
} from './Icons';
import {
  generateStudyPlan,
  getLatestStudyPlan,
  getStudyPlanById,
  toggleStudyPlanTask,
  logStudyActivity,
} from '../services/api';

export default function StudyPlannerView({ initialPlan = null, onConsumeInitialPlan }) {
  const [subject, setSubject] = useState('Operating Systems & Concurrency');
  const [examDate, setExamDate] = useState('In 14 Days');
  const [availableHours, setAvailableHours] = useState('3.0');
  const [topics, setTopics] = useState(
    'Threads & Mutexes, Virtual Memory & TLB, Deadlocks & Banker Algorithm, File Systems'
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPlan, setCurrentPlan] = useState(initialPlan);

  const [pomodoroSeconds, setPomodoroSeconds] = useState(25 * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);
  const [pomodoroNotice, setPomodoroNotice] = useState('');

  useEffect(() => {
    let interval = null;
    if (pomodoroRunning && pomodoroSeconds > 0) {
      interval = setInterval(() => setPomodoroSeconds((s) => s - 1), 1000);
    } else if (pomodoroSeconds === 0) {
      setPomodoroRunning(false);
      logStudyActivity('pomodoro', `Pomodoro Focus: ${subject}`, 25, 'Planner');
      setPomodoroNotice('25-minute focus session logged to Progress');
      setPomodoroSeconds(25 * 60);
    }
    return () => clearInterval(interval);
  }, [pomodoroRunning, pomodoroSeconds, subject]);

  const formatTimer = (seconds) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  const handleGenerate = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError('');
    try {
      const plan = await generateStudyPlan(subject, examDate, availableHours, topics);
      setCurrentPlan(plan);
    } catch (err) {
      setError(err?.message || 'Failed to generate study schedule');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    if (initialPlan) {
      const applyPlan = (planData) => {
        if (cancelled || !planData) return;
        setCurrentPlan(planData);
        setSubject(planData.subject || 'Operating Systems & Concurrency');
        setExamDate(planData.examDate || 'In 14 Days');
        setAvailableHours(String(planData.availableHours || '3.0'));
        onConsumeInitialPlan?.();
      };
      if (Array.isArray(initialPlan.phases)) {
        applyPlan(initialPlan);
      } else if (initialPlan.id) {
        getStudyPlanById(initialPlan.id)
          .then(applyPlan)
          .catch((err) => setError(err?.message || 'Failed to load study plan'));
      }
      return () => {
        cancelled = true;
      };
    }

    getLatestStudyPlan().then((savedPlan) => {
      if (cancelled) return;
      if (savedPlan) {
        setCurrentPlan(savedPlan);
        setSubject(savedPlan.subject || 'Operating Systems & Concurrency');
        setExamDate(savedPlan.examDate || 'In 14 Days');
        setAvailableHours(String(savedPlan.availableHours || '3.0'));
      }
    });
    return () => {
      cancelled = true;
    };
  }, [initialPlan]);

  const toggleTask = async (phaseIdx, taskIdx) => {
    if (!currentPlan) return;
    const targetTask = currentPlan.phases[phaseIdx].tasks[taskIdx];
    const nextCompleted = !targetTask.completed;

    const updated = {
      ...currentPlan,
      phases: currentPlan.phases.map((phase, pI) =>
        pI === phaseIdx
          ? {
              ...phase,
              tasks: phase.tasks.map((task, tI) =>
                tI === taskIdx ? { ...task, completed: nextCompleted } : task
              ),
            }
          : phase
      ),
    };
    setCurrentPlan(updated);

    if (currentPlan.id) {
      await toggleStudyPlanTask(currentPlan.id, targetTask.id, nextCompleted);
    }
  };

  const totalTasks = currentPlan
    ? currentPlan.phases.reduce((sum, p) => sum + (p.tasks?.length || 0), 0)
    : 0;
  const completedTasks = currentPlan
    ? currentPlan.phases.reduce(
        (sum, p) => sum + (p.tasks?.filter((t) => t.completed).length || 0),
        0
      )
    : 0;

  return (
    <div className="max-w-[1440px] mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-desk-enter">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium text-ink-primary tracking-tight">
            Study Planner
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Spaced revision schedules built around your exam dates
          </p>
        </div>

        {/* Pomodoro Focus Strip */}
        <div className="flex items-center gap-3 bg-desk-800 border border-hairline px-4 py-2 rounded-xl self-start md:self-auto">
          <ClockIcon className="w-4 h-4 text-accent" />
          <div className="text-left">
            <div className="text-xs text-ink-muted">Pomodoro focus</div>
            <div className="text-base font-medium font-mono tabular-nums text-ink-primary">
              {formatTimer(pomodoroSeconds)}
            </div>
          </div>
          <div className="flex items-center gap-1.5 pl-3 border-l border-hairline">
            <button
              type="button"
              onClick={() => {
                setPomodoroNotice('');
                setPomodoroRunning(!pomodoroRunning);
              }}
              className="w-8 h-8 rounded-lg bg-accent hover:bg-accent-hover text-desk-950 flex items-center justify-center transition-colors duration-150 ease-desk active:scale-[0.98]"
              title={pomodoroRunning ? 'Pause' : 'Start'}
            >
              {pomodoroRunning ? (
                <PauseIcon className="w-4 h-4" />
              ) : (
                <PlayIcon className="w-4 h-4" />
              )}
            </button>
            <button
              type="button"
              onClick={() => {
                setPomodoroRunning(false);
                setPomodoroSeconds(25 * 60);
              }}
              className="w-8 h-8 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-secondary hover:text-ink-primary flex items-center justify-center transition-colors duration-150 ease-desk"
              title="Reset timer"
            >
              <RefreshCwIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      {pomodoroNotice && (
        <div className="p-3 rounded-xl bg-semantic-positive/10 border border-semantic-positive/30 text-semantic-positive text-xs flex items-center gap-2">
          <CheckCircleIcon className="w-4 h-4 shrink-0" />
          <span>{pomodoroNotice}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Plan Generator Form */}
        <div className="lg:col-span-4 bg-desk-800 border border-hairline rounded-2xl p-5 space-y-4 self-start">
          <div className="flex items-center gap-2 border-b border-hairline pb-3">
            <CalendarIcon className="w-4 h-4 text-ink-muted" />
            <h2 className="text-sm font-medium text-ink-primary">Study goal</h2>
          </div>

          <form onSubmit={handleGenerate} className="space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-semantic-negative/10 border border-semantic-negative/30 text-semantic-negative text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block text-ink-secondary mb-1.5 font-medium">
                Subject or course
              </label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full h-9 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-ink-secondary mb-1.5 font-medium">
                  Exam window
                </label>
                <input
                  type="text"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  placeholder="In 14 Days"
                  className="w-full h-9 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
                />
              </div>
              <div>
                <label className="block text-ink-secondary mb-1.5 font-medium">
                  Hours per day
                </label>
                <input
                  type="number"
                  step="0.5"
                  value={availableHours}
                  onChange={(e) => setAvailableHours(e.target.value)}
                  className="w-full h-9 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary font-mono tabular-nums focus:outline-none transition-colors duration-150 ease-desk"
                />
              </div>
            </div>

            <div>
              <label className="block text-ink-secondary mb-1.5 font-medium">
                Syllabus topics
              </label>
              <textarea
                rows="3"
                value={topics}
                onChange={(e) => setTopics(e.target.value)}
                className="w-full bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 py-2 text-ink-primary focus:outline-none resize-none transition-colors duration-150 ease-desk"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium text-xs shadow-inset-top disabled:opacity-50 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {loading && <LoaderIcon className="w-4 h-4 animate-spin" />}
              <span>{loading ? 'Building schedule' : 'Generate schedule'}</span>
            </button>
          </form>
        </div>

        {/* Schedule Display */}
        <div className="lg:col-span-8 space-y-4">
          {currentPlan ? (
            <div className="space-y-4">
              <div className="p-4 bg-desk-800 border border-hairline border-l-2 border-l-accent rounded-2xl flex flex-wrap items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-medium text-ink-primary">
                    {currentPlan.subject}
                  </h3>
                  <p className="text-xs text-ink-secondary mt-0.5 font-mono tabular-nums">
                    {currentPlan.examDate} · {currentPlan.availableHours}h daily
                  </p>
                </div>
                <span className="font-mono tabular-nums text-xs text-accent">
                  {completedTasks} / {totalTasks} tasks complete
                </span>
              </div>

              <div className="space-y-4">
                {currentPlan.phases.map((phase, pIdx) => (
                  <div
                    key={pIdx}
                    className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-3"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-hairline pb-3">
                      <div className="flex items-center gap-2.5">
                        <h4 className="text-sm font-medium text-ink-primary">{phase.phase}</h4>
                        <span className="text-xs text-ink-muted font-mono tabular-nums">
                          {phase.days}
                        </span>
                      </div>
                      <span className="text-xs text-accent">{phase.focus}</span>
                    </div>

                    <div className="space-y-2">
                      {phase.tasks.map((task, tIdx) => (
                        <div
                          key={task.id}
                          onClick={() => toggleTask(pIdx, tIdx)}
                          className={`flex items-center justify-between gap-3 min-h-[40px] px-3 py-2 rounded-xl border cursor-pointer transition-colors duration-150 ease-desk ${
                            task.completed
                              ? 'bg-desk-950/60 border-hairline text-ink-muted line-through'
                              : 'bg-desk-950 border-hairline hover:border-hairline-strong text-ink-primary'
                          }`}
                        >
                          <div className="flex items-center gap-3 text-xs min-w-0">
                            <input
                              type="checkbox"
                              checked={task.completed}
                              onChange={() => {}}
                              className="rounded bg-desk-900 border-hairline-strong accent-[#e09f3e] focus:ring-0 focus:ring-offset-0 shrink-0"
                            />
                            <span className="truncate">{task.title}</span>
                          </div>
                          <span className="text-xs font-mono tabular-nums text-ink-muted shrink-0">
                            {task.duration}
                          </span>
                        </div>
                      ))}
                    </div>
                  </div>
                ))}
              </div>
            </div>
          ) : (
            <div className="min-h-[360px] flex flex-col items-center justify-center p-8 text-center bg-desk-800/50 border border-dashed border-hairline-strong rounded-2xl">
              <CalendarIcon className="w-6 h-6 text-ink-muted mb-3" />
              <p className="text-sm text-ink-primary font-medium">No schedule yet</p>
              <p className="text-xs text-ink-secondary max-w-sm mt-1">
                Enter your subject and exam window on the left to build a spaced revision timetable
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
