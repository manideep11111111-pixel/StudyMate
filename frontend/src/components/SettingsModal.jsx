import React, { useState, useEffect } from 'react';
import { SettingsIcon, CheckCircleIcon, CloseIcon } from './Icons';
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
    }, 450);
  };

  const handleReset = () => {
    const cleared = clearStoredConfig();
    setConfig(cleared);
    onConfigSaved?.(cleared);
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75">
      <div className="bg-desk-800 border border-hairline-strong rounded-2xl max-w-lg w-full p-6 shadow-modal space-y-5 animate-desk-enter">
        <div className="flex items-center justify-between border-b border-hairline pb-4">
          <div className="flex items-center gap-3">
            <SettingsIcon className="w-4 h-4 text-accent shrink-0" />
            <div>
              <h2 className="text-base font-medium text-ink-primary">LLM settings</h2>
              <p className="text-xs text-ink-secondary">
                Configured via backend .env with optional local overrides
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="w-8 h-8 rounded-lg flex items-center justify-center text-ink-muted hover:text-ink-primary hover:bg-desk-700 transition-colors duration-150 ease-desk"
          >
            <CloseIcon className="w-4 h-4" />
          </button>
        </div>

        {/* Backend .env Status */}
        <div
          className={`p-4 rounded-xl border text-xs space-y-2 ${
            serverConfig?.configured
              ? 'bg-desk-950 border-hairline border-l-2 border-l-semantic-positive'
              : 'bg-desk-950 border-hairline border-l-2 border-l-accent'
          }`}
        >
          <div className="font-medium flex items-center justify-between gap-2 text-ink-primary">
            <span>
              Backend .env:{' '}
              {serverConfig?.configured ? 'Configured' : 'API key missing'}
            </span>
            {serverConfig?.provider && (
              <span className="font-mono text-xs text-ink-secondary">
                {serverConfig.provider}
              </span>
            )}
          </div>
          <div className="text-xs text-ink-secondary space-y-1 font-mono">
            <div>Base URL: {serverConfig?.baseUrl || 'Not set'}</div>
            <div>Model: {serverConfig?.model || 'Not set'}</div>
          </div>
          {!serverConfig?.configured && (
            <p className="text-xs text-accent pt-1">
              Set LLM_BASE_URL, LLM_API_KEY, and LLM_MODEL in .env or enter an override below.
            </p>
          )}
        </div>

        <form onSubmit={handleSave} className="space-y-4 text-xs">
          <div>
            <label className="block text-ink-secondary font-medium mb-1.5">
              Base URL override
            </label>
            <input
              type="url"
              placeholder={serverConfig?.baseUrl || 'https://api.groq.com/openai/v1'}
              value={config.baseUrl}
              onChange={(e) => setConfig({ ...config, baseUrl: e.target.value })}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none font-mono transition-colors duration-150 ease-desk"
            />
          </div>

          <div>
            <label className="block text-ink-secondary font-medium mb-1.5">
              API key override
            </label>
            <input
              type="password"
              placeholder="Leave blank to use .env LLM_API_KEY"
              value={config.apiKey}
              onChange={(e) => setConfig({ ...config, apiKey: e.target.value })}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none font-mono transition-colors duration-150 ease-desk"
            />
          </div>

          <div>
            <label className="block text-ink-secondary font-medium mb-1.5">
              Model override
            </label>
            <input
              type="text"
              placeholder={serverConfig?.model || 'llama-3.3-70b-versatile'}
              value={config.model}
              onChange={(e) => setConfig({ ...config, model: e.target.value })}
              className="w-full h-10 bg-desk-950 border border-hairline focus:border-accent rounded-lg px-3 text-ink-primary placeholder-ink-muted focus:outline-none font-mono transition-colors duration-150 ease-desk"
            />
          </div>

          <div className="pt-2 flex items-center justify-between gap-2">
            <button
              type="button"
              onClick={handleReset}
              className="h-9 px-3 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-secondary hover:text-ink-primary text-xs font-medium transition-colors duration-150 ease-desk"
            >
              Use .env defaults
            </button>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={onClose}
                className="h-9 px-4 rounded-lg bg-desk-700 hover:bg-desk-600 border border-hairline text-ink-primary text-xs font-medium transition-colors duration-150 ease-desk"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="h-9 px-4 rounded-lg bg-ink-primary hover:bg-white text-desk-950 text-xs font-medium shadow-inset-top flex items-center gap-1.5 transition-[transform,opacity,background-color] duration-150 ease-desk active:scale-[0.98]"
              >
                {savedMessage && <CheckCircleIcon className="w-4 h-4 text-semantic-positive" />}
                <span>{savedMessage ? 'Saved' : 'Save'}</span>
              </button>
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
