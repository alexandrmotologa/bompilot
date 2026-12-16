"use client";

import { useEffect, useState } from "react";
import { X } from "@phosphor-icons/react";
import { useWorkspace } from "@/lib/storage/store";

export function SettingsModal({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  if (!open) return null;
  return <SettingsModalContent onClose={onClose} />;
}

function SettingsModalContent({ onClose }: { onClose: () => void }) {
  const { byok, setByok, pushToast, persistenceMode } = useWorkspace();
  const [provider, setProvider] = useState(byok.provider);
  const [apiKey, setApiKey] = useState(byok.apiKey);
  const [webhookUrl, setWebhookUrl] = useState(byok.webhookUrl);

  useEffect(() => {
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [onClose]);

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    setByok({
      provider,
      apiKey: apiKey.trim(),
      webhookUrl: webhookUrl.trim(),
    });
    pushToast({
      tone: "success",
      title: "Session extraction settings saved",
      detail: apiKey.trim()
        ? `Using session BYOK key with ${provider} extraction.`
        : "Using server key or deterministic CSV/regex fallback.",
    });
    onClose();
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="settings-modal-title"
        className="w-full max-w-lg border border-[#CBD5E1] bg-white p-6 shadow-lg"
      >
        <div className="mb-4 flex items-center justify-between gap-4 border-b border-[#CBD5E1] pb-3">
          <h2 id="settings-modal-title" className="font-heading text-lg font-bold text-slate-900">
            Extractor & Webhook Settings
          </h2>
          <button
            type="button"
            aria-label="Close settings dialog"
            onClick={onClose}
            className="btn-nowrap border border-[#CBD5E1] p-1.5 text-slate-600 hover:bg-slate-100 hover:text-slate-900"
          >
            <X size={16} />
          </button>
        </div>

        <form onSubmit={handleSave} className="space-y-4">
          <div className="border border-[#CBD5E1] bg-[#F8FAFC] p-3 text-xs text-slate-700">
            Active workspace storage:{" "}
            <span className="font-mono-num font-semibold text-[#0284C7]">
              {persistenceMode === "supabase" ? "Supabase Postgres (RLS)" : "Browser LocalStorage"}
            </span>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="byok-provider"
              className="block text-xs font-semibold text-slate-800"
            >
              Quote Extraction Engine
            </label>
            <select
              id="byok-provider"
              value={provider}
              onChange={(e) =>
                setProvider(e.target.value as typeof provider)
              }
              className="w-full border border-[#64748B] bg-white px-3 py-2 text-sm text-slate-900"
            >
              <option value="auto">Auto (Server Key or Deterministic Fallback)</option>
              <option value="gemini">Google Gemini (BYOK / Server)</option>
              <option value="openai">OpenAI (BYOK / Server)</option>
              <option value="anthropic">Anthropic Claude (BYOK / Server)</option>
              <option value="deterministic">Deterministic CSV / Regex Only</option>
            </select>
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="byok-api-key"
              className="block text-xs font-semibold text-slate-800"
            >
              Optional Session BYOK API Key
            </label>
            <input
              id="byok-api-key"
              type="password"
              value={apiKey}
              onChange={(e) => setApiKey(e.target.value)}
              placeholder="Kept in memory only for this browser session"
              className="w-full border border-[#64748B] bg-white px-3 py-2 font-mono-num text-sm text-slate-900 placeholder:text-slate-500"
            />
          </div>

          <div className="space-y-1.5">
            <label
              htmlFor="outbox-webhook-url"
              className="block text-xs font-semibold text-slate-800"
            >
              Optional Outbox Webhook URL (HTTPS Only)
            </label>
            <input
              id="outbox-webhook-url"
              type="url"
              value={webhookUrl}
              onChange={(e) => setWebhookUrl(e.target.value)}
              placeholder="https://hooks.example.com/supply-chain-awards"
              className="w-full border border-[#64748B] bg-white px-3 py-2 font-mono-num text-sm text-slate-900 placeholder:text-slate-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="btn-nowrap btn-tactile border border-[#CBD5E1] bg-white px-4 py-2 text-sm font-medium text-slate-700 hover:bg-slate-50"
            >
              Cancel
            </button>
            <button
              type="submit"
              className="btn-nowrap btn-tactile border border-[#0284C7] bg-[#0284C7] px-4 py-2 text-sm font-semibold text-white hover:bg-[#0369A1]"
            >
              Save Settings
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
