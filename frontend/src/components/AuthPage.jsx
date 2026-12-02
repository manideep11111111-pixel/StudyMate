import React, { useState } from 'react';
import {
  BrandMark,
  FileTextIcon,
  UserIcon,
  LockIcon,
  MailIcon,
  GraduationCapIcon,
  EyeIcon,
  EyeOffIcon,
  AlertCircleIcon,
  LoaderIcon,
} from './Icons';
import { loginUser, registerUser, loginAsGuest } from '../services/api';

export default function AuthPage({ onLoginSuccess }) {
  const [mode, setMode] = useState('login');

  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [showDemoHint, setShowDemoHint] = useState(false);

  const [regName, setRegName] = useState('');
  const [regEmail, setRegEmail] = useState('');
  const [regTargetExam, setRegTargetExam] = useState('Computer Science & Operating Systems Finals');
  const [regPassword, setRegPassword] = useState('');
  const [regConfirmPassword, setRegConfirmPassword] = useState('');

  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const handleLoginSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!loginEmail.trim() || !loginPassword.trim()) {
      setError('Enter both your email and password');
      return;
    }

    setLoading(true);
    try {
      const user = await loginUser(loginEmail.trim(), loginPassword, rememberMe);
      onLoginSuccess(user);
    } catch (err) {
      setError(err.message || 'Sign in failed. Check your credentials.');
    } finally {
      setLoading(false);
    }
  };

  const handleRegisterSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (!regName.trim() || !regEmail.trim() || !regPassword.trim()) {
      setError('Fill in all required registration fields');
      return;
    }

    if (regPassword.length < 6) {
      setError('Password must be at least 6 characters');
      return;
    }

    if (regPassword !== regConfirmPassword) {
      setError('Passwords do not match');
      return;
    }

    setLoading(true);
    try {
      const user = await registerUser(
        regName.trim(),
        regEmail.trim(),
        regPassword,
        regTargetExam.trim()
      );
      onLoginSuccess(user);
    } catch (err) {
      setError(err.message || 'Registration failed. Try again.');
    } finally {
      setLoading(false);
    }
  };

  const handleQuickDemoLogin = async () => {
    setError('');
    setLoading(true);
    try {
      const guest = await loginAsGuest();
      onLoginSuccess(guest);
    } catch (err) {
      setError(err?.message || 'Demo sign in failed. Check that the backend is running.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen bg-desk-900 text-ink-primary grid grid-cols-1 lg:grid-cols-12">
      {/* Left Editorial & Product Preview Pane */}
      <section className="lg:col-span-7 bg-desk-950 border-b lg:border-b-0 lg:border-r border-hairline p-6 sm:p-12 lg:p-16 flex flex-col justify-between gap-12">
        <div className="flex items-center gap-2.5">
          <BrandMark className="w-5 h-5 text-accent" />
          <span className="text-base font-semibold text-ink-primary tracking-tight">
            StudyMate AI
          </span>
        </div>

        <div className="max-w-xl space-y-6">
          <h1 className="font-serif text-4xl sm:text-5xl font-normal text-ink-primary tracking-[-0.02em] leading-[1.06]">
            Study from your notes, not guesswork
          </h1>
          <p className="text-base text-ink-secondary leading-relaxed max-w-lg">
            Ask questions grounded in your lecture PDFs, organize exam schedules, and test recall with targeted practice quizzes.
          </p>

          {/* Product Moment Preview */}
          <div className="bg-desk-800 border border-hairline rounded-2xl p-5 space-y-4">
            <div className="flex items-center justify-between text-xs text-ink-muted">
              <div className="flex items-center gap-2">
                <FileTextIcon className="w-4 h-4 text-ink-muted" />
                <span className="text-ink-secondary font-medium">
                  OS-Lecture-06-Deadlocks.pdf
                </span>
              </div>
              <span className="font-mono tabular-nums">Chunk 04</span>
            </div>

            <div className="border-l-2 border-accent pl-3.5 space-y-1.5">
              <p className="text-sm text-ink-primary leading-relaxed">
                Deadlock occurs only when mutual exclusion, hold and wait, no preemption, and circular wait hold at the same time.
              </p>
              <p className="text-xs text-ink-muted font-mono">
                Citation · Section 6.2 · Grounded retrieval
              </p>
            </div>

            <div className="pt-3 border-t border-hairline space-y-2">
              <div className="flex items-center justify-between text-xs">
                <span className="text-ink-secondary">Operating Systems mastery</span>
                <span className="font-mono tabular-nums text-accent font-medium">78%</span>
              </div>
              <div className="w-full h-1.5 bg-desk-700 rounded-full overflow-hidden">
                <div className="h-full bg-accent rounded-full w-[78%]" />
              </div>
            </div>
          </div>
        </div>

        <div className="text-xs text-ink-muted">
          Academic workspace · Chat, document retrieval, planner, and mastery tracking
        </div>
      </section>

      {/* Right Authentication Form Pane */}
      <section className="lg:col-span-5 p-6 sm:p-12 flex items-center justify-center bg-desk-900">
        <div className="w-full max-w-md space-y-6 animate-desk-enter">
          <div className="flex items-start justify-between gap-4">
            <div>
              <h2 className="text-2xl font-medium text-ink-primary tracking-tight">
                {mode === 'login' ? 'Sign in' : 'Create account'}
              </h2>
              <p className="text-sm text-ink-secondary mt-1">
                {mode === 'login'
                  ? 'Access your study workspace'
                  : 'Set up your student account'}
              </p>
            </div>

            <div className="flex p-1 bg-desk-950 border border-hairline rounded-xl shrink-0">
              <button
                type="button"
                onClick={() => {
                  setMode('login');
                  setError('');
                }}
                className={`h-8 px-3 rounded-lg text-xs transition-colors duration-150 ease-desk ${
                  mode === 'login'
                    ? 'bg-desk-700 text-ink-primary font-medium shadow-inset-top'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                onClick={() => {
                  setMode('register');
                  setError('');
                }}
                className={`h-8 px-3 rounded-lg text-xs transition-colors duration-150 ease-desk ${
                  mode === 'register'
                    ? 'bg-desk-700 text-ink-primary font-medium shadow-inset-top'
                    : 'text-ink-secondary hover:text-ink-primary'
                }`}
              >
                Register
              </button>
            </div>
          </div>

          {error && (
            <div className="p-3 rounded-xl bg-semantic-negative/10 border border-semantic-negative/30 text-semantic-negative text-xs flex items-center gap-2">
              <AlertCircleIcon className="w-4 h-4 shrink-0" />
              <span>{error}</span>
            </div>
          )}

          <div className="space-y-4">
            <button
              type="button"
              onClick={handleQuickDemoLogin}
              disabled={loading}
              className="w-full h-10 px-4 rounded-lg bg-desk-800 hover:bg-desk-700 border border-hairline-strong text-ink-primary font-medium text-sm flex items-center justify-center transition-colors duration-150 ease-desk active:scale-[0.98] disabled:opacity-50"
            >
              Try demo workspace (Alex Chen)
            </button>

            <div className="flex items-center gap-3">
              <div className="flex-1 border-t border-hairline" />
              <span className="text-xs text-ink-muted">or continue with email</span>
              <div className="flex-1 border-t border-hairline" />
            </div>
          </div>

          {mode === 'login' ? (
            <form onSubmit={handleLoginSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  University email
                </label>
                <div className="relative">
                  <MailIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={loginEmail}
                    onChange={(e) => setLoginEmail(e.target.value)}
                    placeholder="student@university.edu"
                    className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                  />
                </div>
              </div>

              <div>
                <div className="flex items-center justify-between mb-1.5">
                  <label className="block text-xs font-medium text-ink-secondary">
                    Password
                  </label>
                  <button
                    type="button"
                    onClick={() => setShowDemoHint((v) => !v)}
                    className="text-xs text-ink-muted hover:text-ink-primary transition-colors duration-150 ease-desk"
                  >
                    Demo credentials
                  </button>
                </div>
                <div className="relative">
                  <LockIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                  <input
                    type={showPassword ? 'text' : 'password'}
                    required
                    value={loginPassword}
                    onChange={(e) => setLoginPassword(e.target.value)}
                    placeholder="Password"
                    className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-10 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-3 top-3 text-ink-muted hover:text-ink-primary transition-colors duration-150 ease-desk"
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                  >
                    {showPassword ? <EyeOffIcon className="w-4 h-4" /> : <EyeIcon className="w-4 h-4" />}
                  </button>
                </div>
                {showDemoHint && (
                  <p className="mt-2 text-xs text-ink-secondary font-mono bg-desk-800 border border-hairline rounded-lg px-3 py-2">
                    alex.chen@university.edu / password123
                  </p>
                )}
              </div>

              <label className="flex items-center gap-2 text-xs text-ink-secondary cursor-pointer select-none pt-1">
                <input
                  type="checkbox"
                  checked={rememberMe}
                  onChange={(e) => setRememberMe(e.target.checked)}
                  className="rounded bg-desk-950 border-hairline-strong accent-[#e09f3e] focus:ring-0 focus:ring-offset-0"
                />
                <span>Keep me signed in</span>
              </label>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium text-sm shadow-inset-top disabled:opacity-50 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <LoaderIcon className="w-4 h-4 animate-spin" />
                    <span>Signing in</span>
                  </>
                ) : (
                  <span>Sign in</span>
                )}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegisterSubmit} className="space-y-4">
              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Full name
                </label>
                <div className="relative">
                  <UserIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={regName}
                    onChange={(e) => setRegName(e.target.value)}
                    placeholder="Maya Patel"
                    className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  University email
                </label>
                <div className="relative">
                  <MailIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                  <input
                    type="email"
                    required
                    value={regEmail}
                    onChange={(e) => setRegEmail(e.target.value)}
                    placeholder="maya.patel@university.edu"
                    className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                  Target exam or subject
                </label>
                <div className="relative">
                  <GraduationCapIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                  <input
                    type="text"
                    required
                    value={regTargetExam}
                    onChange={(e) => setRegTargetExam(e.target.value)}
                    placeholder="Operating Systems & Algorithms Finals"
                    className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                  />
                </div>
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Password
                  </label>
                  <div className="relative">
                    <LockIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={regPassword}
                      onChange={(e) => setRegPassword(e.target.value)}
                      placeholder="Min 6 chars"
                      className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-medium text-ink-secondary mb-1.5">
                    Confirm password
                  </label>
                  <div className="relative">
                    <LockIcon className="w-4 h-4 text-ink-muted absolute left-3 top-3" />
                    <input
                      type={showPassword ? 'text' : 'password'}
                      required
                      value={regConfirmPassword}
                      onChange={(e) => setRegConfirmPassword(e.target.value)}
                      placeholder="Repeat password"
                      className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg pl-9 pr-3 text-sm text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
                    />
                  </div>
                </div>
              </div>

              <button
                type="submit"
                disabled={loading}
                className="w-full h-11 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium text-sm shadow-inset-top disabled:opacity-50 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98] flex items-center justify-center gap-2"
              >
                {loading ? (
                  <>
                    <LoaderIcon className="w-4 h-4 animate-spin" />
                    <span>Creating account</span>
                  </>
                ) : (
                  <span>Create account</span>
                )}
              </button>
            </form>
          )}

          <div className="text-center text-xs text-ink-secondary">
            {mode === 'login' ? (
              <span>
                No account yet?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('register');
                    setError('');
                  }}
                  className="text-accent hover:text-accent-hover font-medium"
                >
                  Create one
                </button>
              </span>
            ) : (
              <span>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => {
                    setMode('login');
                    setError('');
                  }}
                  className="text-accent hover:text-accent-hover font-medium"
                >
                  Sign in
                </button>
              </span>
            )}
          </div>
        </div>
      </section>
    </div>
  );
}
