import React, { useState } from 'react';
import { 
  CheckCircleIcon, 
  SparklesIcon, 
  AwardIcon, 
  RefreshCwIcon, 
  PlayIcon 
} from './Icons';
import { generateQuiz, saveProgressData, getProgressData } from '../services/api';

export default function QuizArena() {
  const [topic, setTopic] = useState('Computer Systems & Algorithms');
  const [difficulty, setDifficulty] = useState('medium');
  const [numQuestions, setNumQuestions] = useState(5);
  const [loading, setLoading] = useState(false);
  const [quiz, setQuiz] = useState(null);

  // Quiz Execution State
  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [revealed, setRevealed] = useState({});
  const [quizFinished, setQuizFinished] = useState(false);

  const handleStartQuiz = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setQuizFinished(false);
    setCurrentIdx(0);
    setSelectedAnswers({});
    setRevealed({});

    try {
      const generated = await generateQuiz(topic, numQuestions, difficulty);
      setQuiz(generated);
    } catch (err) {
      alert('Failed to generate quiz');
    } finally {
      setLoading(false);
    }
  };

  const handleSelectOption = (qId, optionIdx) => {
    if (revealed[qId] || quizFinished) return;
    setSelectedAnswers((prev) => ({ ...prev, [qId]: optionIdx }));
  };

  const handleCheckAnswer = (qId) => {
    if (selectedAnswers[qId] === undefined) return;
    setRevealed((prev) => ({ ...prev, [qId]: true }));
  };

  const handleFinishQuiz = async () => {
    setQuizFinished(true);
    // Trigger celebratory confetti if available
    try {
      if (typeof window !== 'undefined' && window.confetti) {
        window.confetti({ particleCount: 80, spread: 70, origin: { y: 0.6 } });
      }
    } catch (e) {}

    // Update Progress Data
    try {
      const progress = await getProgressData();
      let correctCount = 0;
      quiz.questions.forEach((q) => {
        if (selectedAnswers[q.id] === q.correctAnswer) correctCount++;
      });
      const pct = Math.round((correctCount / quiz.questions.length) * 100);

      const updated = {
        ...progress,
        totalQuizzesTaken: (progress.totalQuizzesTaken || 0) + 1,
        averageScore: Math.round(((progress.averageScore || 80) + pct) / 2),
        recentActivities: [
          {
            id: Date.now(),
            type: 'quiz',
            title: `${quiz.topic} Quiz`,
            score: `${pct}%`,
            time: 'Just now'
          },
          ...(progress.recentActivities || []).slice(0, 5)
        ]
      };
      saveProgressData(updated);
    } catch (e) {}
  };

  const calculateScore = () => {
    if (!quiz) return { correct: 0, total: 0, percentage: 0 };
    let correct = 0;
    quiz.questions.forEach((q) => {
      if (selectedAnswers[q.id] === q.correctAnswer) correct++;
    });
    return {
      correct,
      total: quiz.questions.length,
      percentage: Math.round((correct / quiz.questions.length) * 100),
    };
  };

  return (
    <div className="max-w-4xl mx-auto p-4 sm:p-6 space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-slate-800 pb-5">
        <div>
          <div className="flex items-center space-x-2">
            <h1 className="text-2xl font-bold text-slate-100">Interactive Quiz Arena</h1>
            <span className="px-2.5 py-0.5 rounded-full text-xs font-mono bg-amber-500/20 text-amber-300 border border-amber-500/30">
              Quiz Agent
            </span>
          </div>
          <p className="text-sm text-slate-400 mt-1">
            Generate customized practice challenges, evaluate recall with instant feedback, and diagnose learning gaps.
          </p>
        </div>

        {quiz && !quizFinished && (
          <button
            onClick={() => setQuiz(null)}
            className="text-xs text-slate-400 hover:text-slate-200 flex items-center space-x-1"
          >
            <RefreshCwIcon className="w-3.5 h-3.5" />
            <span>Change Topic</span>
          </button>
        )}
      </div>

      {!quiz ? (
        /* Quiz Generation Form */
        <div className="bg-slate-800/60 border border-slate-700 rounded-2xl p-6 max-w-xl mx-auto space-y-5">
          <div className="flex items-center space-x-2 border-b border-slate-700 pb-3">
            <SparklesIcon className="w-5 h-5 text-amber-400" />
            <h2 className="text-sm font-semibold text-slate-200">Generate New Quiz</h2>
          </div>

          <form onSubmit={handleStartQuiz} className="space-y-4 text-xs">
            <div>
              <label className="block text-slate-300 mb-1 font-medium">Topic or Conceptual Focus</label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="e.g. Operating System Deadlocks, Dynamic Programming, TCP/IP"
                className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3.5 py-2.5 text-slate-200 focus:outline-none focus:border-amber-500"
                required
              />
            </div>

            <div className="grid grid-cols-2 gap-3">
              <div>
                <label className="block text-slate-300 mb-1 font-medium">Difficulty Level</label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="easy">Beginner / Fundamentals</option>
                  <option value="medium">Intermediate / Conceptual</option>
                  <option value="hard">Advanced / Problem Solving</option>
                </select>
              </div>

              <div>
                <label className="block text-slate-300 mb-1 font-medium">Question Count</label>
                <select
                  value={numQuestions}
                  onChange={(e) => setNumQuestions(Number(e.target.value))}
                  className="w-full bg-slate-900 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-amber-500"
                >
                  <option value="3">3 Questions (Quick Sprint)</option>
                  <option value="5">5 Questions (Standard)</option>
                  <option value="10">10 Questions (Deep Assessment)</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:from-amber-500 hover:to-orange-500 text-white font-semibold text-xs shadow-lg shadow-amber-500/20 transition-all flex items-center justify-center space-x-2"
            >
              <PlayIcon className="w-4 h-4" />
              <span>{loading ? 'Synthesizing Questions...' : 'Launch Quiz Assessment'}</span>
            </button>
          </form>
        </div>
      ) : quizFinished ? (
        /* Quiz Finished & Results Summary */
        <div className="bg-slate-800/80 border border-slate-700 rounded-3xl p-8 text-center space-y-6">
          <div className="w-16 h-16 rounded-2xl bg-amber-500/20 text-amber-400 border border-amber-500/30 flex items-center justify-center mx-auto shadow-xl shadow-amber-500/10">
            <AwardIcon className="w-8 h-8" />
          </div>

          <div>
            <h2 className="text-2xl font-black text-slate-100">Assessment Completed!</h2>
            <p className="text-xs text-slate-400 mt-1">Topic: {quiz.topic}</p>
          </div>

          {(() => {
            const score = calculateScore();
            return (
              <div className="max-w-xs mx-auto p-4 bg-slate-900/80 border border-slate-800 rounded-2xl">
                <div className="text-4xl font-extrabold text-transparent bg-clip-text bg-gradient-to-r from-amber-400 to-orange-400">
                  {score.percentage}%
                </div>
                <div className="text-xs text-slate-400 mt-1">
                  {score.correct} of {score.total} questions answered correctly
                </div>
              </div>
            );
          })()}

          <div className="flex justify-center space-x-3">
            <button
              onClick={() => {
                setQuizFinished(false);
                setSelectedAnswers({});
                setRevealed({});
                setCurrentIdx(0);
              }}
              className="px-5 py-2.5 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-semibold transition-colors"
            >
              Retry Quiz
            </button>
            <button
              onClick={() => setQuiz(null)}
              className="px-5 py-2.5 rounded-xl bg-gradient-to-r from-amber-600 to-orange-600 hover:opacity-90 text-white text-xs font-semibold shadow-md shadow-amber-500/20 transition-opacity"
            >
              New Topic Assessment
            </button>
          </div>
        </div>
      ) : (
        /* Question Runner */
        <div className="space-y-6">
          {/* Progress Bar & Indicators */}
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>
              Question <strong className="text-slate-100">{currentIdx + 1}</strong> of {quiz.questions.length}
            </span>
            <span className="font-mono text-amber-400">{quiz.difficulty.toUpperCase()}</span>
          </div>

          <div className="w-full bg-slate-800 h-2 rounded-full overflow-hidden">
            <div
              className="bg-gradient-to-r from-amber-500 to-orange-500 h-full transition-all duration-300"
              style={{ width: `${((currentIdx + 1) / quiz.questions.length) * 100}%` }}
            />
          </div>

          {/* Current Question Card */}
          {(() => {
            const q = quiz.questions[currentIdx];
            const isRevealed = revealed[q.id];
            const chosen = selectedAnswers[q.id];

            return (
              <div className="bg-slate-800/60 border border-slate-700 rounded-3xl p-6 space-y-6">
                <h3 className="text-base sm:text-lg font-bold text-slate-100 leading-snug">
                  {q.question}
                </h3>

                {/* Options */}
                <div className="space-y-3">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen === optIdx;
                    let optionStyle = 'bg-slate-900/80 border-slate-700/80 text-slate-200 hover:border-slate-600';

                    if (isRevealed) {
                      if (optIdx === q.correctAnswer) {
                        optionStyle = 'bg-emerald-500/20 border-emerald-500/60 text-emerald-200';
                      } else if (isSelected && optIdx !== q.correctAnswer) {
                        optionStyle = 'bg-red-500/20 border-red-500/60 text-red-200';
                      }
                    } else if (isSelected) {
                      optionStyle = 'bg-amber-500/20 border-amber-500 text-amber-200 shadow-md shadow-amber-500/10';
                    }

                    return (
                      <button
                        key={optIdx}
                        onClick={() => handleSelectOption(q.id, optIdx)}
                        className={`w-full text-left p-4 rounded-2xl border text-xs sm:text-sm font-medium flex items-center justify-between transition-all ${optionStyle}`}
                      >
                        <div className="flex items-center space-x-3">
                          <span className="w-6 h-6 rounded-lg bg-slate-800 border border-slate-700 flex items-center justify-center font-mono text-xs">
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span>{opt}</span>
                        </div>
                        {isRevealed && optIdx === q.correctAnswer && (
                          <CheckCircleIcon className="w-5 h-5 text-emerald-400 shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {/* Explanation Reveal */}
                {isRevealed && (
                  <div className="p-4 rounded-2xl bg-slate-900/80 border border-slate-700 text-xs space-y-1">
                    <span className="font-semibold text-amber-400">Explanation:</span>
                    <p className="text-slate-300">{q.explanation}</p>
                  </div>
                )}

                {/* Controls */}
                <div className="flex items-center justify-between pt-4 border-t border-slate-700/60">
                  {!isRevealed ? (
                    <button
                      onClick={() => handleCheckAnswer(q.id)}
                      disabled={chosen === undefined}
                      className="px-5 py-2 rounded-xl bg-amber-600 hover:bg-amber-500 disabled:opacity-40 disabled:cursor-not-allowed text-white text-xs font-semibold shadow-md shadow-amber-500/20 transition-all"
                    >
                      Check Answer
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex space-x-2">
                    {currentIdx > 0 && (
                      <button
                        onClick={() => setCurrentIdx((i) => i - 1)}
                        className="px-4 py-2 rounded-xl bg-slate-700 hover:bg-slate-600 text-slate-200 text-xs font-medium"
                      >
                        Previous
                      </button>
                    )}

                    {currentIdx < quiz.questions.length - 1 ? (
                      <button
                        onClick={() => setCurrentIdx((i) => i + 1)}
                        className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white text-xs font-medium shadow-md shadow-indigo-500/20"
                      >
                        Next Question
                      </button>
                    ) : (
                      <button
                        onClick={handleFinishQuiz}
                        className="px-5 py-2 rounded-xl bg-gradient-to-r from-emerald-600 to-teal-600 text-white text-xs font-bold shadow-md shadow-emerald-500/20"
                      >
                        Finish & View Results
                      </button>
                    )}
                  </div>
                </div>
              </div>
            );
          })()}
        </div>
      )}
    </div>
  );
}
