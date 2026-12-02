import React, { useState, useEffect } from 'react';
import { SettingsIcon, SparklesIcon, CheckCircleIcon } from './Icons';
import {
  clearStoredConfig,
  getServerLLMConfig,
  getStoredConfig,
  saveConfig,
} from '../services/api';

export default function SettingsModal({ isOpen, onClose, onConfigSaved }) {
  const [config, setConfig] = useState(getStoredConfig());
  const [serverConfig, setServerConfig] = useState(null);
  const [savedMessage, setSavedMessage] = useState(false);

  useEffect(() => {
    if (!isOpen) return;
    setConfig(getStoredConfig());
    getServerLLMConfig().then(setServerConfig);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleSave = (e) => {
    e.preventDefault();
    saveConfig(config);
    setSavedMessage(true);
    setTimeout(() => {
      setSavedMessage(false);
      onConfigSaved?.(getStoredConfig());
      onClose();
    }, 500);
  };

  const handleReset = () => {
    const cleared = clearStoredConfig();
    setConfig(cleared);
    onConfigSaved?.(cleared);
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
              <h2 className="text-base font-bold text-slate-100">OpenAI-Compatible LLM Settings</h2>
              <p className="text-xs text-slate-400">Configured via backend .env (with optional overrides)</p>
            </div>
          </div>
          <button
            onClick={onClose}
            className="text-slate-400 hover:text-slate-200 text-lg p-1"
          >
            ✕
          </button>
        </div>

        {/* Backend .env Status */}
        <div
          className={`p-3.5 rounded-2xl border text-xs space-y-1.5 ${
            serverConfig?.configured
              ? 'bg-emerald-500/10 border-emerald-500/30 text-emerald-200'
              : 'bg-amber-500/10 border-amber-500/30 text-amber-200'
          }`}
        >
          <div className="font-semibold flex items-center justify-between">
            <span>
              Backend <code>.env</code> Status:{' '}
              {serverConfig?.configured ? 'Configured & Active' : 'API Key Missing'}
            </span>
            {serverConfig?.provider && (
              <span className="font-mono text-[10px] px-2 py-0.5 rounded bg-slate-900/70 border border-slate-700">
                {serverConfig.provider}
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-300 space-y-0.5 font-mono">
            <div>Base URL: {serverConfig?.baseUrl || 'Not set'}</div>
            <div>Model: {serverConfig?.model || 'Not set'}</div>
          </div>
          {!serverConfig?.configured && (
            <p className="text-[11px] text-amber-300 pt-1">
              Set <code>LLM_BASE_URL</code>, <code>LLM_API_KEY</code>, and <code>LLM_MODEL</code> in{' '}
              <code>.env</code> (e.g. Groq) or enter an override below.
            </p>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="block text-slate-300 font-medium mb-1">
              Optional Base URL Override
            </label>
            <input
              type="url"
              placeholder={serverConfig?.baseUrl || 'https://api.groq.com/openai/v1'}
              value={config.baseUrl}
              onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1">
              Optional API Key Override
            </label>
            <input
              type="password"
              placeholder="Leave blank to use .env LLM_API_KEY"
              value={config.apiKey}
              onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>

          <div>
            <label className="block text-slate-300 font-medium mb-1">
              Optional Model Override
            </label>
            <input
              type="text"
              placeholder={serverConfig?.model || 'llama-3.3-70b-versatile'}
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="w-full bg-slate-800 border border-slate-700 rounded-xl px-3.5 py-2 text-slate-200 focus:outline-none focus:border-indigo-500 font-mono"
            />
          </div>

          <div className="pt-2 flex items-center justify-between">
            <button
              type="button"
              onClick={handleReset}
              className="px-3 py-2 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
            >
              Use .env Defaults
            </button>
            <div className="flex items-center space-x-2">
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
                {savedMessage ? (
                  <CheckCircleIcon className="w-4 h-4 text-emerald-300" />
                ) : (
                  <SparklesIcon className="w-4 h-4" />
                )}
                <span>{savedMessage ? 'Saved!' : 'Save Overrides'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
