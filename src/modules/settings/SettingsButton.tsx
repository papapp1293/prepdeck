"use client";

import { useEffect, useState } from "react";
import {
  DEFAULT_SETTINGS,
  getLlmSettings,
  saveLlmSettings,
  type LlmSettings,
} from "./settings";

export function SettingsButton() {
  const [open, setOpen] = useState(false);
  const [settings, setSettings] = useState<LlmSettings>(DEFAULT_SETTINGS);

  useEffect(() => {
    setSettings(getLlmSettings());
  }, [open]);

  const save = () => {
    saveLlmSettings(settings);
    setOpen(false);
  };

  return (
    <>
      <button
        onClick={() => setOpen(true)}
        className="rounded-md border border-zinc-700 px-3 py-1 text-xs text-zinc-300 hover:border-zinc-500 hover:text-zinc-100"
      >
        {settings.provider === "mock" ? "AI: mock mode" : "AI: Claude"} ⚙
      </button>
      {open && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60"
          onClick={() => setOpen(false)}
        >
          <div
            className="w-full max-w-md rounded-xl border border-zinc-700 bg-zinc-900 p-5 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <h2 className="text-sm font-semibold text-zinc-100">
              AI provider settings
            </h2>
            <p className="mt-1 text-xs text-zinc-400">
              Mock mode works offline with canned interviewer behavior — good
              for exploring the app. Switch to Claude for real challenge
              generation, interviews, and grading.
            </p>

            <label className="mt-4 block text-xs font-medium text-zinc-300">
              Provider
              <select
                value={settings.provider}
                onChange={(e) =>
                  setSettings({
                    ...settings,
                    provider: e.target.value as LlmSettings["provider"],
                  })
                }
                className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 text-sm text-zinc-100"
              >
                <option value="mock">Mock (offline, free)</option>
                <option value="anthropic">Claude (Anthropic API)</option>
              </select>
            </label>

            {settings.provider === "anthropic" && (
              <>
                <label className="mt-3 block text-xs font-medium text-zinc-300">
                  API key
                  <input
                    type="password"
                    value={settings.apiKey}
                    onChange={(e) =>
                      setSettings({ ...settings, apiKey: e.target.value })
                    }
                    placeholder="sk-ant-… (leave blank to use the server's key)"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 font-mono text-sm text-zinc-100"
                  />
                </label>
                <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                  Stored only in this browser's localStorage and sent only to
                  this app's own /api/llm proxy. On a shared machine, clear it
                  when you're done.
                </p>
                <label className="mt-3 block text-xs font-medium text-zinc-300">
                  Model
                  <input
                    value={settings.model}
                    onChange={(e) =>
                      setSettings({ ...settings, model: e.target.value })
                    }
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 font-mono text-sm text-zinc-100"
                  />
                </label>
                <label className="mt-3 block text-xs font-medium text-zinc-300">
                  Owner passcode{" "}
                  <span className="font-normal text-zinc-500">(optional)</span>
                  <input
                    type="password"
                    value={settings.ownerPasscode}
                    onChange={(e) =>
                      setSettings({ ...settings, ownerPasscode: e.target.value })
                    }
                    placeholder="lifts the demo's trial limits for you"
                    className="mt-1 w-full rounded-md border border-zinc-700 bg-zinc-800 px-2 py-1.5 font-mono text-sm text-zinc-100"
                  />
                </label>
                <p className="mt-1 text-[11px] leading-snug text-zinc-500">
                  Only matters on the hosted demo, where visitors get a couple
                  of free runs on the owner&apos;s key. The passcode removes
                  that per-visitor limit for you; the monthly spending cap still
                  applies.
                </p>
              </>
            )}

            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setOpen(false)}
                className="rounded-md px-3 py-1.5 text-xs text-zinc-400 hover:text-zinc-200"
              >
                Cancel
              </button>
              <button
                onClick={save}
                className="rounded-md bg-emerald-600 px-3 py-1.5 text-xs font-medium text-white hover:bg-emerald-500"
              >
                Save
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
