import React, { useState } from 'react';
import { SettingsIcon, SparklesIcon, CheckCircleIcon } from './Icons';
import { getStoredConfig, saveConfig } from '../services/api';

export default function SettingsModal({ isOpen, onClose, onConfigSaved }) {
  const [config, setConfig] = useState(getStoredConfig());
  const [savedMessage, setSavedMessage] = useState(false);

  if (!isOpen) return null;

  const handleSave = (e) => {
    e.preventDefault();
    saveConfig(config);
    setSavedMessage(true);
    setTimeout(() => {
      setSavedMessage(false);
      onConfigSaved?.(config);
      onClose();
    }, 600);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/70 backdrop-blur-sm">
      <div className="bg-slate-900 border border-slate-700 rounded-3xl max-w-lg w-full p-6 shadow-2xl space-y-5 animate-in fade-in zoom-in duration-200">
        <div className="flex items-center justify-between border-b border-slate-800 pb-3">
          <div className="flex items-center space-x-2.5">
            <div className="p-2 rounded-xl bg-indigo-500/20 text-indigo-400 border border-indigo-500/30">
              <SettingsIcon className="w-5 h-5" />
            </div>
            <div>
              <h2 className="text-base font-bold text-slate-100">AI Platform Settings</h2>
              <p className="text-xs text-slate-400">Configure LLM providers and agent parameters</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-lg p-1"
          >
            ✕
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          {/* Provider Selection */}
          <div>
            <label className="block text-slate-300 font-semibold mb-1.5">Intelligence Provider</label>
            <div className="grid grid-cols-3 gap-2">
              {[
                { id: 'simulation', name: 'Simulator', desc: 'Zero API Key needed' },
                { id: 'gemini', name: 'Google Gemini', desc: 'gemini-1.5/2.0' },
                { id: 'openai', name: 'OpenAI', desc: 'gpt-4o/mini' },
              ].map((p) => (
                <button
                  type="button"
                  key={p.id}
                  onClick={() => setConfig({ ...config, provider: p.id })}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    config.provider === p.id
                      ? 'bg-indigo-600/20 border-indigo-500 text-indigo-200'
                      : 'bg-slate-800/60 border-slate-700 text-slate-400 hover:border-slate-600'
                  }`}
                >
                  <div className="font-bold text-slate-100">{p.name}</div>
                  <div className="text-[10px] text-slate-400 mt-0.5">{p.desc}</div>
                </button>
              ))}
            </div>
          </div>

          {/* Gemini API Key */}
          {config.provider === 'gemini' && (
            <div className="space-y-1">
              <label className="block text-slate-300 font-medium">Google Gemini API Key</label>
              <input
                type="password"
                placeholder="AIzaSy..."
                value={config.geminiKey}
                onChange={(e) => setConfig({ ...config, geminiKey: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500"
              />
              <span className="text-[10px] text-slate-400">
                Obtain a free key from <a href="https://aistudio.google.com" target="_blank" rel="noreferrer" className="text-indigo-400 underline">Google AI Studio</a>.
              </span>
            </div>
          )}

          {/* OpenAI API Key */}
          {config.provider === 'openai' && (
            <div className="space-y-1">
              <label className="block text-slate-300 font-medium">OpenAI API Key</label>
              <input
                type="password"
                placeholder="sk-..."
                value={config.openaiKey}
                onChange={(e) => setConfig({ ...config, openaiKey: e.target.value })}
                className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500"
              />
            </div>
          )}

          {/* Model Selection */}
          <div>
            <label className="block text-slate-300 font-medium mb-1">Target Model Architecture</label>
            <select
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3 py-2 text-slate-200 focus:outline-none focus:border-indigo-500"
            >
              <option value="gemini-2.5-flash">Gemini 2.5 Flash (Recommended fast & accurate)</option>
              <option value="gemini-2.0-flash">Gemini 2.0 Flash (Next-gen reasoning)</option>
              <option value="gemini-1.5-flash">Gemini 1.5 Flash (Legacy)</option>
              <option value="gemini-1.5-pro">Gemini 1.5 Pro (Deep complex analysis)</option>
              <option value="gpt-4o-mini">OpenAI GPT-4o-mini</option>
              <option value="gpt-4o">OpenAI GPT-4o</option>
            </select>
          </div>

          <div className="pt-2 flex items-center justify-end space-x-3">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-semibold"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="px-5 py-2 rounded-xl bg-gradient-to-r from-indigo-600 to-purple-600 hover:opacity-90 text-white text-xs font-semibold shadow-md shadow-indigo-500/20 flex items-center space-x-1.5"
            >
              {savedMessage ? <CheckCircleIcon className="w-4 h-4 text-emerald-300" /> : <SparklesIcon className="w-4 h-4" />}
              <span>{savedMessage ? 'Settings Saved!' : 'Apply Configuration'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
