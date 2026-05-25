import Anthropic from "@anthropic-ai/sdk";

console.log("[GoodbyePaywall] background script loaded");

export interface PaywallFix {
  remove: string[];
  unlockOverflow: string[];
  unblur: string[];
  unlockBody: boolean;
}

export interface UsageInfo {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

const HAIKU_INPUT_COST_PER_M  = 0.80;
const HAIKU_OUTPUT_COST_PER_M = 4.00;

function calcCost(inputTokens: number, outputTokens: number): number {
  return (inputTokens / 1_000_000) * HAIKU_INPUT_COST_PER_M
       + (outputTokens / 1_000_000) * HAIKU_OUTPUT_COST_PER_M;
}

const SYSTEM_PROMPT = `You are an expert at identifying paywall elements on web pages.

You will receive a JSON summary of suspicious DOM elements (pre-filtered by keyword) and hidden content detected on the page. Based on this, return a JSON object identifying what to fix:

{
  "remove": [],         // CSS selectors for elements to completely remove (modals, overlays, paywalls, subscribe banners)
  "unlockOverflow": [], // CSS selectors for elements with overflow:hidden cutting off article content
  "unblur": [],         // CSS selectors for elements with blur/opacity hiding article content
  "unlockBody": false   // true if body/html overflow:hidden is preventing page scroll
}

Rules:
- Use the "selector" field from the input directly — these are already valid CSS selectors
- Only include elements that are genuinely blocking/hiding content
- Return ONLY valid JSON, no explanation or markdown`;

async function identifyPaywall(html: string, apiKey: string): Promise<{ fix: PaywallFix; usage: UsageInfo }> {
  console.log("[GoodbyePaywall] calling Claude, HTML length:", html.length);
  const client = new Anthropic({ apiKey, dangerouslyAllowBrowser: true });

  const truncated = html.length > 150000 ? html.slice(0, 150000) + "\n<!-- truncated -->" : html;

  const message = await client.messages.create({
    model: "claude-haiku-4-5-20251001",
    max_tokens: 1024,
    system: SYSTEM_PROMPT,
    messages: [
      {
        role: "user",
        content: `Identify paywall elements in this HTML:\n\n${truncated}`,
      },
    ],
  });

  const block = message.content[0];
  if (block.type !== "text") throw new Error("Unexpected response type from Claude");

  console.log("[GoodbyePaywall] Claude response:", block.text);
  console.log("[GoodbyePaywall] usage:", message.usage);

  const jsonText = block.text.replace(/^```(?:json)?\n?/, "").replace(/\n?```$/, "").trim();
  const fix = JSON.parse(jsonText) as PaywallFix;
  const usage: UsageInfo = {
    inputTokens: message.usage.input_tokens,
    outputTokens: message.usage.output_tokens,
    costUsd: calcCost(message.usage.input_tokens, message.usage.output_tokens),
  };
  return { fix, usage };
}

browser.runtime.onMessage.addListener(
  (message: { type: string; html?: string }, _sender, sendResponse) => {
    console.log("[GoodbyePaywall] background received message:", message.type);

    if (message.type === "REMOVE_PAYWALL" && message.html) {
      browser.storage.local.get("apiKey").then(({ apiKey }) => {
        if (!apiKey) {
          sendResponse({ error: "No API key set. Please go to Options and enter your Anthropic API key." });
          return;
        }
        identifyPaywall(message.html!, apiKey as string)
          .then(({ fix, usage }) => {
            console.log("[GoodbyePaywall] fix:", JSON.stringify(fix));
            sendResponse({ fix, usage });
          })
          .catch((err) => {
            console.error("[GoodbyePaywall] error:", err);
            sendResponse({ error: String(err) });
          });
      });
      return true;
    }
    return false;
  }
);
