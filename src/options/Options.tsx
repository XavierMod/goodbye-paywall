import React, { useEffect, useState } from "react";
import "./options.css";

export default function Options() {
  const [apiKey, setApiKey] = useState("");
  const [saved, setSaved] = useState(false);

  useEffect(() => {
    browser.storage.local.get("apiKey").then(({ apiKey }) => {
      if (apiKey) setApiKey(apiKey as string);
    });
  }, []);

  async function handleSave(e: React.FormEvent) {
    e.preventDefault();
    await browser.storage.local.set({ apiKey: apiKey.trim() });
    setSaved(true);
    setTimeout(() => setSaved(false), 2000);
  }

  return (
    <div className="options">
      <div className="header">
        <span className="logo">🔓</span>
        <h1>Goodbye Paywall — Settings</h1>
      </div>

      <form onSubmit={handleSave} className="form">
        <label htmlFor="apiKey">
          Anthropic API Key
          <a
            href="https://console.anthropic.com/settings/keys"
            target="_blank"
            rel="noreferrer"
            className="help-link"
          >
            Get one here
          </a>
        </label>
        <input
          id="apiKey"
          type="password"
          value={apiKey}
          onChange={(e) => setApiKey(e.target.value)}
          placeholder="sk-ant-..."
          autoComplete="off"
          spellCheck={false}
        />
        <p className="hint">
          Your key is stored locally in your browser and only sent to Anthropic's API.
        </p>
        <button type="submit">
          {saved ? "Saved!" : "Save"}
        </button>
      </form>
    </div>
  );
}
