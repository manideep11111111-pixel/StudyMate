import React, { useState, useEffect } from 'react';
import { 
  CalendarIcon, 
  SparklesIcon, 
  CheckCircleIcon, 
  ClockIcon, 
  PlayIcon, 
  PauseIcon, 
  RefreshCwIcon 
} from './Icons';
import {
  generateStudyPlan,
  getLatestStudyPlan,
  toggleStudyPlanTask,
  logStudyActivity
} from '../services/api';

export default function StudyPlannerView() {
  const [subject, setSubject] = useState('Operating Systems & Concurrency');
  const [examDate, setExamDate] = useState('In 14 Days');
  const [availableHours, setAvailableHours] = useState('3.0');
  const [topics, setTopics] = useState('Threads & Mutexes, Virtual Memory & TLB, Deadlocks & Banker Algorithm, File Systems');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [currentPlan, setCurrentPlan] = useState(null);

  // Pomodoro Focus Timer State
  const [pomodoroSeconds, setPomodoroSeconds] = useState(25 * 60);
  const [pomodoroRunning, setPomodoroRunning] = useState(false);

  useEffect(() => {
    let interval = null;
    if (pomodoroRunning && pomodoroSeconds > 0) {
      interval = setInterval(() => setPomodoroSeconds((s) => s - 1), 1000);
    } else if (pomodoroSeconds === 0) {
      setPomodoroRunning(false);
      logStudyActivity('pomodoro', `Pomodoro Focus: ${subject}`, 25, 'Planner Agent');
      alert('⏰ Pomodoro session completed! 25 minutes logged to your progress.');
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
      setError(err?.message || 'Failed to generate study timetable via LLM API.');
    } finally {
      setLoading(false);
    }
  };

  // Load saved plan on mount if one exists
  useEffect(() => {
    let cancelled = false;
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
  }, []);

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

  return (
    <div className="max-w-6xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Intelligent Study Planner</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
              Planner Agent
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Automates personalized revision timetables and spaced learning tasks based on exam dates.
          </p>
        </div>

        {/* Pomodoro Timer Widget */}
        <div className="flex items-center space-x-3 bg-slate-800/80 border border-slate-700 px-4 py-2 rounded-2xl shadow-lg">
          <ClockIcon className="w-5 h-5 text-indigo-400" />
          <div className="text-left">
            <div className="text-[10px] uppercase font-mono tracking-wider text-slate-400">Pomodoro Focus</div>
            <div className="text-lg font-bold font-mono text-slate-100">{formatTimer(pomodoroSeconds)}</div>
          </div>
          <div className="flex items-center space-x-1 pl-2 border-l border-slate-700">
            <button
              onClick={() => setPomodoroRunning(!pomodoroRunning)}
              className="p-1.5 rounded-lg bg-indigo-600 hover:bg-indigo-500 text-white transition-colors"
              title={pomodoroRunning ? 'Pause' : 'Start'}
            >
              {pomodoroRunning ? <PauseIcon className="w-4 h-4" /> : <PlayIcon className="w-4 h-4" />}
            </button>
            <button
              onClick={() => {
                setPomodoroRunning(false);
                setPomodoroSeconds(25 * 60);
              }}
              className="p-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-300 transition-colors"
              title="Reset"
            >
              <RefreshCwIcon className="w-4 h-4" />
            </button>
          </div>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
        {/* Left Column: Plan Generator Form */}
        <div className="lg:col-span-1 bg-slate-800/60 border border-slate-700/80 rounded-2xl p-5 space-y-4">
          <div className="flex items-center space-x-2 border-b border-slate-700 pb-3">
            <CalendarIcon className="w-5 h-5 text-emerald-400" />
            <h2 className="text-sm font-semibold text-slate-200">Configure Academic Goal</h2>
          </div>

          <form onSubmit={handleGenerate} className="space-y-3.5 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-red-500/10 border border-red-500/30 text-red-300 text-xs">
                {error}
              </div>
            )}
            <div>
              <label className="block text-slate-400 mb-1 font-medium">Subject / Course Name</label>
              <input
                type="text"
                value={subject}
                onChange={(e) => setSubject(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Exam Date</label>
                <input
                  type="text"
                  value={examDate}
                  onChange={(e) => setExamDate(e.target.value)}
                  placeholder="e.g. In 14 Days"
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
              <div>
                <label className="block text-slate-400 mb-1 font-medium">Hours / Day</label>
                <input
                  type="number"
                  step="0.5"
                  value={availableHours}
                  onChange={(e) => setAvailableHours(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500"
                />
              </div>
            </div>

            <div>
              <label className="block text-slate-400 mb-1 font-medium">Syllabus Topics (comma separated)</label>
              <textarea
                rows="3"
                value={topics}
                onChange={(e) => setTopics(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-emerald-500 resize-none"
              />
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-2.5 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 hover:from-emerald-500 hover:to-teal-500 text-white font-semibold shadow-md shadow-emerald-500/20 transition-all flex items-center justify-center space-x-2"
            >
              <SparklesIcon className="w-4 h-4" />
              <span>{loading ? 'Synthesizing Plan...' : 'Generate Adaptive Schedule'}</span>
            </button>
          </form>
        </div>

        {/* Right Column: Interactive Schedule Display */}
        <div className="lg:col-span-2 space-y-4">
          {currentPlan ? (
            <div className="space-y-4">
              <div className="p-4 bg-emerald-500/10 border border-emerald-500/20 rounded-2xl flex items-center justify-between">
                <div>
                  <h3 className="text-sm font-bold text-emerald-300">{currentPlan.subject} Roadmap</h3>
                  <p className="text-xs text-slate-400">
                    Target: {currentPlan.examDate} • {currentPlan.availableHours}h daily dedicated focus
                  </p>
                </div>
                <span className="px-2.5 py-1 rounded-full text-[11px] font-mono bg-emerald-500/20 text-emerald-300 border border-emerald-500/30">
                  Adaptive Spaced Repetition
                </span>
              </div>

              {/* Phases */}
              <div className="space-y-3">
                {currentPlan.phases.map((phase, pIdx) => (
                  <div key={pIdx} className="bg-slate-800/60 border border-slate-700 rounded-2xl p-4 space-y-3">
                    <div className="flex items-center justify-between border-b border-slate-700/60 pb-2">
                      <div className="flex items-center space-x-2">
                        <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                        <h4 className="text-xs font-bold text-slate-200">{phase.phase}</h4>
                        <span className="text-[10px] text-slate-400 font-mono">({phase.days})</span>
                      </div>
                      <span className="text-[11px] text-emerald-400 font-medium">{phase.focus}</span>
                    </div>

                    <div className="space-y-2">
                      {phase.tasks.map((task, tIdx) => (
                        <div
                          key={task.id}
                          onClick={() => toggleTask(pIdx, tIdx)}
                          className={`flex items-center justify-between p-2.5 rounded-xl border cursor-pointer transition-all ${
                            task.completed
                              ? 'bg-slate-900/40 border-slate-800 text-slate-500 line-through'
                              : 'bg-slate-900/80 border-slate-700/70 text-slate-200 hover:border-slate-600'
                          }`}
                        >
                          <div className="flex items-center space-x-3 text-xs">
                            <input
                              type="checkbox"
                              checked={task.completed}
                              onChange={() => {}}
                              className="rounded border-slate-700 text-emerald-600 focus:ring-emerald-500"
                            />
                            <span>{task.title}</span>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 bg-slate-800 px-2 py-0.5 rounded">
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
            <div className="p-12 text-center bg-slate-800/20 border border-dashed border-slate-800 rounded-2xl">
              <CalendarIcon className="w-12 h-12 text-slate-600 mx-auto mb-2" />
              <p className="text-sm text-slate-300 font-medium">No study schedule generated yet</p>
              <p className="text-xs text-slate-500 mt-1">
                Configure your subject and exam window on the left, then click Generate Adaptive Schedule.
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
