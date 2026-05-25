import React, { useState } from "react";
import type { UsageInfo } from "../background/background";
import "./popup.css";

type Status = "idle" | "extracting" | "processing" | "done" | "error";
type Counts = { removed: number; unlocked: number; unblurred: number };

export default function Popup() {
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string>("");
  const [counts, setCounts] = useState<Counts | null>(null);
  const [usage, setUsage] = useState<UsageInfo | null>(null);

  async function handleRemove() {
    setStatus("extracting");
    setError("");
    setCounts(null);
    setUsage(null);

    try {
      const [tab] = await browser.tabs.query({
        active: true,
        currentWindow: true,
      });
      if (!tab.id) throw new Error("No active tab found");

      const { html } = (await browser.tabs.sendMessage(tab.id, {
        type: "GET_HTML",
      })) as { html: string };
      if (!html) throw new Error("Could not extract page HTML");

      setStatus("processing");

      const result = (await browser.runtime.sendMessage({
        type: "REMOVE_PAYWALL",
        html,
      })) as { fix?: unknown; usage?: UsageInfo; error?: string };

      if (result.error) throw new Error(result.error);
      if (!result.fix) throw new Error("No fix returned from Claude");
      if (result.usage) setUsage(result.usage);

      const applyResult = (await browser.tabs.sendMessage(tab.id, {
        type: "APPLY_FIX",
        fix: result.fix,
      })) as { result: Counts };
      setCounts(applyResult.result);
      setStatus("done");
    } catch (err) {
      setError(String(err instanceof Error ? err.message : err));
      setStatus("error");
    }
  }

  function openOptions() {
    browser.runtime.openOptionsPage();
  }

  const nothingDone =
    counts &&
    counts.removed === 0 &&
    counts.unlocked === 0 &&
    counts.unblurred === 0;

  return (
    <div className="popup">
      <div className="header">
        <h1>Goodbye Paywall</h1>
      </div>

      <button
        className="remove-btn"
        onClick={handleRemove}
        disabled={status === "extracting" || status === "processing"}
      >
        {status === "extracting" && "Extracting page..."}
        {status === "processing" && "Asking Claude..."}
        {(status === "idle" || status === "done" || status === "error") &&
          "Remove Paywall"}
      </button>

      {status === "done" && counts && !nothingDone && (
        <p className="success">
          Removed {counts.removed} · Unlocked {counts.unlocked} · Unblurred{" "}
          {counts.unblurred}
        </p>
      )}
      {status === "done" && nothingDone && (
        <p className="error-msg">Nothing matched — paywall may be dynamic.</p>
      )}

      {usage && (
        <p className="usage">
          {(usage.inputTokens + usage.outputTokens).toLocaleString()} tokens · $
          {usage.costUsd.toFixed(5)}
        </p>
      )}

      {status === "error" && <p className="error-msg">{error}</p>}

      <button className="options-link" onClick={openOptions}>
        Settings (API Key)
      </button>
    </div>
  );
}
