import React, { useState, useEffect } from 'react';
import {
  CheckCircleIcon,
  AwardIcon,
  RefreshCwIcon,
  PlayIcon,
  LoaderIcon,
} from './Icons';
import { generateQuiz, submitQuizResult, getQuizById } from '../services/api';

const DIFFICULTY_LABELS = {
  easy: 'Fundamentals',
  medium: 'Intermediate',
  hard: 'Advanced',
};

export default function QuizArena({ initialQuiz = null, onConsumeInitialQuiz }) {
  const [topic, setTopic] = useState('Computer Systems & Algorithms');
  const [difficulty, setDifficulty] = useState('medium');
  const [numQuestions, setNumQuestions] = useState(5);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [quiz, setQuiz] = useState(initialQuiz);

  const [currentIdx, setCurrentIdx] = useState(0);
  const [selectedAnswers, setSelectedAnswers] = useState({});
  const [revealed, setRevealed] = useState({});
  const [quizFinished, setQuizFinished] = useState(false);

  useEffect(() => {
    if (!initialQuiz) return;
    let cancelled = false;
    const applyQuiz = (qData) => {
      if (cancelled || !qData) return;
      setQuiz(qData);
      setTopic(qData.topic || 'Computer Systems & Algorithms');
      setDifficulty(qData.difficulty || 'medium');
      setQuizFinished(false);
      setCurrentIdx(0);
      setSelectedAnswers({});
      setRevealed({});
      setError('');
      onConsumeInitialQuiz?.();
    };

    if (Array.isArray(initialQuiz.questions) && initialQuiz.questions.length > 0) {
      applyQuiz(initialQuiz);
    } else if (initialQuiz.id) {
      getQuizById(initialQuiz.id)
        .then(applyQuiz)
        .catch((err) => setError(err?.message || 'Failed to load quiz'));
    }
    return () => {
      cancelled = true;
    };
  }, [initialQuiz]);

  const handleStartQuiz = async (e) => {
    e?.preventDefault();
    setLoading(true);
    setError('');
    setQuizFinished(false);
    setCurrentIdx(0);
    setSelectedAnswers({});
    setRevealed({});

    try {
      const generated = await generateQuiz(topic, numQuestions, difficulty);
      setQuiz(generated);
    } catch (err) {
      setError(err?.message || 'Failed to generate quiz');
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
    try {
      if (typeof window !== 'undefined' && window.confetti) {
        window.confetti({ particleCount: 60, spread: 60, origin: { y: 0.6 } });
      }
    } catch (e) {}

    try {
      let correctCount = 0;
      quiz.questions.forEach((q) => {
        if (selectedAnswers[q.id] === q.correctAnswer) correctCount++;
      });
      const pct = Math.round((correctCount / quiz.questions.length) * 100);
      await submitQuizResult(
        quiz.id || 'quiz_' + Date.now(),
        pct,
        correctCount,
        quiz.questions.length,
        quiz.topic
      );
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
    <div className="max-w-4xl mx-auto px-4 sm:px-8 py-6 sm:py-8 space-y-6 animate-desk-enter">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 border-b border-hairline pb-5">
        <div>
          <h1 className="text-2xl sm:text-3xl font-medium text-ink-primary tracking-tight">
            Quiz Arena
          </h1>
          <p className="text-sm text-ink-secondary mt-1">
            Generate practice questions, check answers as you go, and record scores
          </p>
        </div>

        {quiz && !quizFinished && (
          <button
            type="button"
            onClick={() => setQuiz(null)}
            className="h-9 px-3 rounded-lg bg-desk-800 border border-hairline text-xs text-ink-secondary hover:text-ink-primary inline-flex items-center gap-1.5 transition-colors duration-150 ease-desk self-start md:self-auto"
          >
            <RefreshCwIcon className="w-3.5 h-3.5" />
            <span>Change topic</span>
          </button>
        )}
      </div>

      {!quiz ? (
        <div className="bg-desk-800 border border-hairline rounded-2xl p-6 max-w-2xl space-y-5">
          <div className="border-b border-hairline pb-3">
            <h2 className="text-sm font-medium text-ink-primary">New quiz</h2>
          </div>

          <form onSubmit={handleStartQuiz} className="space-y-4 text-xs">
            {error && (
              <div className="p-3 rounded-xl bg-semantic-negative/10 border border-semantic-negative/30 text-semantic-negative text-xs">
                {error}
              </div>
            )}

            <div>
              <label className="block text-ink-secondary mb-1.5 font-medium">
                Topic or concept
              </label>
              <input
                type="text"
                value={topic}
                onChange={(e) => setTopic(e.target.value)}
                placeholder="Operating System Deadlocks, Dynamic Programming, TCP/IP"
                className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                required
              />
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-ink-secondary mb-1.5 font-medium">
                  Difficulty
                </label>
                <select
                  value={difficulty}
                  onChange={(e) => setDifficulty(e.target.value)}
                  className="w-full bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 py-2.5 text-xs leading-4 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
                >
                  <option value="easy">Fundamentals</option>
                  <option value="medium">Intermediate</option>
                  <option value="hard">Advanced</option>
                </select>
              </div>

              <div>
                <label className="block text-ink-secondary mb-1.5 font-medium">
                  Questions
                </label>
                <select
                  value={numQuestions}
                  onChange={(e) => setNumQuestions(Number(e.target.value))}
                  className="w-full bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 py-2.5 text-xs leading-4 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
                >
                  <option value="3">3 questions</option>
                  <option value="5">5 questions</option>
                  <option value="10">10 questions</option>
                </select>
              </div>
            </div>

            <button
              type="submit"
              disabled={loading}
              className="w-full h-10 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium text-xs shadow-inset-top disabled:opacity-50 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] flex items-center justify-center gap-2"
            >
              {loading ? (
                <LoaderIcon className="w-4 h-4 animate-spin" />
              ) : (
                <PlayIcon className="w-4 h-4" />
              )}
              <span>{loading ? 'Generating questions' : 'Start quiz'}</span>
            </button>
          </form>
        </div>
      ) : quizFinished ? (
        <div className="bg-desk-800 border border-hairline rounded-2xl p-8 max-w-2xl space-y-6">
          <div className="w-12 h-12 rounded-xl bg-desk-700 border border-hairline flex items-center justify-center text-accent">
            <AwardIcon className="w-6 h-6" />
          </div>

          <div>
            <h2 className="text-xl font-medium text-ink-primary">Assessment completed</h2>
            <p className="text-xs text-ink-secondary mt-1">{quiz.topic}</p>
          </div>

          {(() => {
            const score = calculateScore();
            return (
              <div className="p-5 bg-desk-950 border border-hairline border-l-2 border-l-accent rounded-xl space-y-1">
                <div className="text-4xl font-medium font-mono tabular-nums text-accent">
                  {score.percentage}%
                </div>
                <div className="text-xs text-ink-secondary font-mono tabular-nums">
                  {score.correct} of {score.total} correct
                </div>
              </div>
            );
          })()}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              onClick={() => {
                setQuizFinished(false);
                setSelectedAnswers({});
                setRevealed({});
                setCurrentIdx(0);
              }}
              className="h-10 px-4 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-primary text-xs font-medium transition-colors duration-150 ease-desk"
            >
              Retry quiz
            </button>
            <button
              type="button"
              onClick={() => setQuiz(null)}
              className="h-10 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
            >
              New topic
            </button>
          </div>
        </div>
      ) : (
        <div className="max-w-3xl space-y-5">
          <div className="flex items-center justify-between text-xs text-ink-secondary">
            <span className="font-mono tabular-nums">
              Question <strong className="font-medium text-ink-primary">{currentIdx + 1}</strong> of{' '}
              {quiz.questions.length}
            </span>
            <span className="font-mono text-accent">
              {DIFFICULTY_LABELS[quiz.difficulty] || quiz.difficulty}
            </span>
          </div>

          <div className="w-full bg-desk-800 h-1.5 rounded-full overflow-hidden">
            <div
              className="bg-accent h-full w-full origin-left transition-transform duration-300 ease-desk"
              style={{
                transform: `scaleX(${(currentIdx + 1) / quiz.questions.length})`,
              }}
            />
          </div>

          {(() => {
            const q = quiz.questions[currentIdx];
            const isRevealed = revealed[q.id];
            const chosen = selectedAnswers[q.id];

            return (
              <div className="bg-desk-800 border border-hairline rounded-2xl p-6 space-y-5">
                <h3 className="text-base sm:text-lg font-medium text-ink-primary leading-snug">
                  {q.question}
                </h3>

                <div className="space-y-2.5">
                  {q.options.map((opt, optIdx) => {
                    const isSelected = chosen === optIdx;
                    let optionStyle =
                      'bg-desk-950 border-hairline text-ink-primary hover:border-hairline-strong';

                    if (isRevealed) {
                      if (optIdx === q.correctAnswer) {
                        optionStyle =
                          'bg-semantic-positive/10 border-semantic-positive/50 text-ink-primary';
                      } else if (isSelected && optIdx !== q.correctAnswer) {
                        optionStyle =
                          'bg-semantic-negative/10 border-semantic-negative/50 text-ink-primary';
                      }
                    } else if (isSelected) {
                      optionStyle =
                        'bg-desk-700 border-hairline-strong border-l-2 border-l-accent text-ink-primary shadow-inset-top';
                    }

                    return (
                      <button
                        key={optIdx}
                        type="button"
                        onClick={() => handleSelectOption(q.id, optIdx)}
                        className={`w-full text-left p-3.5 rounded-xl border text-xs sm:text-sm flex items-center justify-between gap-3 transition-colors duration-150 ease-desk ${optionStyle}`}
                      >
                        <div className="flex items-center gap-3 min-w-0">
                          <span className="w-6 h-6 rounded-md bg-desk-800 border border-hairline flex items-center justify-center font-mono text-xs text-ink-secondary shrink-0">
                            {String.fromCharCode(65 + optIdx)}
                          </span>
                          <span>{opt}</span>
                        </div>
                        {isRevealed && optIdx === q.correctAnswer && (
                          <CheckCircleIcon className="w-4 h-4 text-semantic-positive shrink-0" />
                        )}
                      </button>
                    );
                  })}
                </div>

                {isRevealed && (
                  <div className="p-4 rounded-xl bg-desk-950 border border-hairline border-l-2 border-l-accent text-xs space-y-1">
                    <span className="font-medium text-accent">Explanation</span>
                    <p className="text-ink-secondary leading-relaxed">{q.explanation}</p>
                  </div>
                )}

                <div className="flex items-center justify-between pt-4 border-t border-hairline">
                  {!isRevealed ? (
                    <button
                      type="button"
                      onClick={() => handleCheckAnswer(q.id)}
                      disabled={chosen === undefined}
                      className="h-9 px-4 rounded-lg bg-accent hover:bg-accent-hover disabled:opacity-40 disabled:cursor-not-allowed text-desk-950 text-xs font-medium transition-colors duration-150 ease-desk active:scale-[0.98]"
                    >
                      Check answer
                    </button>
                  ) : (
                    <div />
                  )}

                  <div className="flex items-center gap-2">
                    {currentIdx > 0 && (
                      <button
                        type="button"
                        onClick={() => setCurrentIdx((i) => i - 1)}
                        className="h-9 px-4 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-primary text-xs font-medium transition-colors duration-150 ease-desk"
                      >
                        Previous
                      </button>
                    )}

                    {currentIdx < quiz.questions.length - 1 ? (
                      <button
                        type="button"
                        onClick={() => setCurrentIdx((i) => i + 1)}
                        className="h-9 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
                      >
                        Next question
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={handleFinishQuiz}
                        className="h-9 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
                      >
                        Finish quiz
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
