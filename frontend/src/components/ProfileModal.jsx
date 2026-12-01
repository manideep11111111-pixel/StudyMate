import React, { useState, useEffect } from 'react';
import { UserIcon, LockIcon, CheckCircleIcon, SparklesIcon } from './Icons';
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
      setStatus({ type: 'success', text: 'Profile updated successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to update profile.' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handlePasswordChange = async (e) => {
    e.preventDefault();
    setStatus({ type: '', text: '' });
    if (newPassword.length < 6) {
      setStatus({ type: 'error', text: 'New password must be at least 6 characters.' });
      return;
    }
    if (newPassword !== confirmPassword) {
      setStatus({ type: 'error', text: 'New passwords do not match.' });
      return;
    }
    setSavingPassword(true);
    try {
      await changeUserPassword(currentPassword, newPassword);
      setCurrentPassword('');
      setNewPassword('');
      setConfirmPassword('');
      setStatus({ type: 'success', text: 'Password updated successfully.' });
    } catch (err) {
      setStatus({ type: 'error', text: err.message || 'Failed to update password.' });
    } finally {
      setSavingPassword(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-3">
            <div
              className={`w-10 h-10 rounded-xl bg-gradient-to-tr ${
                currentUser.avatarBg || 'from-indigo-600 to-purple-600'
              } flex items-center justify-center font-bold text-sm text-white`}
            >
              {currentUser.initials || 'ST'}
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">Student Account & Security</h2>
              <p className="text-xs text-slate-400">{currentUser.email}</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-lg p-1"
          >
            ✕
          </button>
        </div>

        {status.text && (
          <div
            className={`p-3 rounded-xl text-xs border flex items-center space-x-2 ${
              status.type === 'success'
                ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-300'
                : 'bg-red-500/10 border-red-500/30 text-red-300'
            }`}
          >
            <CheckCircleIcon className="w-4 h-4 shrink-0" />
            <span>{status.text}</span>
          </div>
        )}

        <form onSubmit={handleProfileSave} className="space-y-3 text-xs border-b border-slate-800 pb-4">
          <div className="flex items-center space-x-1.5 text-slate-300 font-semibold">
            <UserIcon className="w-4 h-4 text-indigo-400" />
            <span>Profile Details</span>
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Full Name</label>
            <input
              type="text"
              required
              value={name}
              onChange={(e) => setName(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div>
            <label className="block text-slate-400 mb-1">Target Exam / Subject</label>
            <input
              type="text"
              value={targetExam}
              onChange={(e) => setTargetExam(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500"
            />
          </div>
          <div className="flex justify-end">
            <button
              type="submit"
              disabled={savingProfile}
              className="px-4 py-2 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-semibold disabled:opacity-50 flex items-center space-x-1.5"
            >
              <SparklesIcon className="w-3.5 h-3.5" />
              <span>{savingProfile ? 'Saving...' : 'Save Profile'}</span>
            </button>
          </div>
        </form>

        <form onSubmit={handlePasswordChange} className="space-y-3 text-xs">
          <div className="flex items-center space-x-1.5 text-slate-300 font-semibold">
            <LockIcon className="w-4 h-4 text-purple-400" />
            <span>Change Password</span>
          </div>
          <input
            type="password"
            required
            placeholder="Current password"
            value={currentPassword}
            onChange={(e) => setCurrentPassword(e.target.value)}
            className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-purple-500"
          />
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <input
              type="password"
              required
              placeholder="New password (min 6 chars)"
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-purple-500"
            />
            <input
              type="password"
              required
              placeholder="Confirm new password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-purple-500"
            />
          </div>
          <div className="flex justify-end space-x-2 pt-1">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 font-semibold"
            >
              Close
            </button>
            <button
              type="submit"
              disabled={savingPassword}
              className="px-4 py-2 rounded-xl bg-gradient-to-r from-purple-600 to-pink-600 hover:opacity-90 text-white font-semibold disabled:opacity-50"
            >
              {savingPassword ? 'Updating...' : 'Update Password'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
