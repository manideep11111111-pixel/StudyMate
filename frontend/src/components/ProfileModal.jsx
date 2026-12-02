import React, { useState, useEffect } from 'react';
import { UserIcon, LockIcon, CheckCircleIcon, CloseIcon } from './Icons';
import { updateUserProfile, changeUserPassword } from '../services/api';

export default function ProfileModal({ isOpen, onClose, currentUser, onUserUpdated }) {
  const [name, setName] = useState(currentUser?.name || '');
  const [targetExam, setTargetExam] = useState(currentUser?.targetExam || '');
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [savingProfile, setSavingProfile] = useState(false);
  const [savingPassword, setSavingPassword] = useState(false);
  const [status, setStatus] = useState({ type: '', text: '' });

  useEffect(() => {
    if (isOpen && currentUser) {
      setName(currentUser.name || '');
      setTargetExam(currentUser.targetExam || '');
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatus({ type: '', text: '' });
    }
  }, [isOpen, currentUser]);

  if (!isOpen || !currentUser) return null;

  const handleProfileSave = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    setSavingProfile(true);
    try {
      const updated = await updateUserProfile(name, targetExam);
      onUserUpdated?.(updated);
      setStatus({ type: 'success', text: 'Profile updated' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to update profile' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    if (newPassword.length < 6) {
      setStatus({ type: 'error', text: 'New password must be at least 6 characters' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({ type: 'error', text: 'New passwords do not match' });
      return;
    }
    setSavingPassword(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatus({ type: 'success', text: 'Password updated' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to update password' });
    } finally {
      setSavingPassword(false);
    }
  };

  const initials =
    currentUser.initials || currentUser.name?.slice(0, 2).toUpperCase() || 'ST';

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
      <div className="bg-desk-800 border border-hairline-strong rounded-2xl max-w-lg w-full p-6 shadow-modal space-y-5 animate-desk-enter">
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-lg bg-desk-700 border border-hairline flex items-center justify-center font-mono font-medium text-xs text-ink-primary">
              {initials}
            </div>
            <div>
              <h2 className="text-base font-medium text-ink-primary">Account and security</h2>
              <p className="text-xs text-ink-secondary">{currentUser.email}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close account modal"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-desk-700 transition-colors duration-150 ease-desk"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {status.text && (
          <div
            className={`p-3 rounded-xl text-xs border flex items-center gap-2 ${
              status.type === 'success'
                ? 'bg-semantic-positive/10 border-semantic-positive/30 text-semantic-positive'
                : 'bg-semantic-negative/10 border-semantic-negative/30 text-semantic-negative'
            }`}
          >
            <CheckCircleIcon className="w-4 h-4 shrink-0" />
            <span>{status.text}</span>
          </div>
        )}

        <form onSubmit={handleProfileSave} className="space-y-3 text-xs border-b border-hairline pb-5">
          <div className="flex items-center gap-2 text-ink-primary font-medium">
            <UserIcon className="w-4 h-4 text-ink-muted" />
            <span>Profile details</span>
          </div>
          <div>
            <label className="block text-ink-secondary mb-1.5">Full name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
            />
          </div>
          <div>
            <label className="block text-ink-secondary mb-1.5">Target exam or subject</label>
            <input
              type="text"
              value={targetExam}
              onChange={(e) => setTargetExam(e.target.value)}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary focus:outline-none transition-colors duration-150 ease-desk"
            />
          </div>
          <div className="flex justify-end pt-1">
            <button
              type="submit"
              disabled={savingProfile}
              className="h-9 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 font-medium shadow-inset-top disabled:opacity-50 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
            >
              {savingProfile ? 'Saving' : 'Save profile'}
            </button>
          </div>
        </form>

        <form onSubmit={handlePasswordChange} className="space-y-3 text-xs">
          <div className="flex items-center gap-2 text-ink-primary font-medium">
            <LockIcon className="w-4 h-4 text-ink-muted" />
            <span>Change password</span>
          </div>
          <input
            type="password"
            required
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="password"
              required
              placeholder="New password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
            />
            <input
              type="password"
              required
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none transition-colors duration-150 ease-desk"
            />
          </div>
          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="h-9 px-4 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-primary font-medium transition-colors duration-150 ease-desk"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={savingPassword}
              className="h-9 px-4 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline-strong text-ink-primary font-medium disabled:opacity-50 transition-colors duration-150 ease-desk"
            >
              {savingPassword ? 'Updating' : 'Update password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
