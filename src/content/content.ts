import type { PaywallFix } from "../background/background";

console.log("[GoodbyePaywall] content script loaded on", window.location.href);

browser.runtime.onMessage.addListener(
  (message: { type: string; fix?: PaywallFix }, _sender, sendResponse) => {
    console.log("[GoodbyePaywall] content received message:", message.type);

    if (message.type === "GET_HTML") {
      const summary = getPaywallSummary();
      console.log("[GoodbyePaywall] summary:", summary);
      sendResponse({ html: summary });
      return false;
    }

    if (message.type === "APPLY_FIX" && message.fix) {
      const result = applyFix(message.fix);
      console.log("[GoodbyePaywall] fix applied:", result);
      sendResponse({ ok: true, result });
      return false;
    }

    return false;
  }
);

const PAYWALL_KEYWORDS = /paywall|modal|overlay|subscribe|gate|wall|signup|sign-up|signin|sign-in|login|premium|unlock|metered|curtain|blocker|softwall|hardwall|regwall/i;

function buildSelector(el: Element): string {
  if (el.id) return `#${CSS.escape(el.id)}`;
  const classes = Array.from(el.classList)
    .slice(0, 3)
    .map((c) => `.${CSS.escape(c)}`)
    .join("");
  return el.tagName.toLowerCase() + classes;
}

function getPaywallSummary(): string {
  const suspicious: Array<{ selector: string; classes: string; id: string; tag: string; fixedPos: boolean; zIndex: string }> = [];

  document.querySelectorAll<HTMLElement>("*").forEach((el) => {
    const id = el.id ?? "";
    const classes = typeof el.className === "string" ? el.className : "";
    if (!PAYWALL_KEYWORDS.test(`${id} ${classes}`)) return;

    const style = window.getComputedStyle(el);
    suspicious.push({
      selector: buildSelector(el),
      id,
      classes,
      tag: el.tagName.toLowerCase(),
      fixedPos: style.position === "fixed" || style.position === "absolute",
      zIndex: style.zIndex,
    });
  });

  // Also capture elements with blur or overflow:hidden that could be hiding content
  const hiddenContent: Array<{ selector: string; issue: string }> = [];
  document.querySelectorAll<HTMLElement>("*").forEach((el) => {
    const style = window.getComputedStyle(el);
    const id = el.id ?? "";
    const classes = typeof el.className === "string" ? el.className : "";
    const sel = buildSelector(el);

    if (parseFloat(style.filter?.replace("blur(", "") ?? "0") > 0) {
      hiddenContent.push({ selector: sel, issue: "blur" });
    }
    if ((style.overflow === "hidden" || style.overflowY === "hidden") &&
        (el === document.body || el === document.documentElement)) {
      hiddenContent.push({ selector: sel, issue: "overflow:hidden on body/html" });
    }
  });

  const bodyStyle = window.getComputedStyle(document.body);
  const htmlStyle = window.getComputedStyle(document.documentElement);

  return JSON.stringify({
    suspicious: suspicious.slice(0, 60),
    hiddenContent: hiddenContent.slice(0, 20),
    bodyOverflow: bodyStyle.overflow,
    htmlOverflow: htmlStyle.overflow,
    url: window.location.href,
  }, null, 2);
}

function applyFix(fix: PaywallFix): Record<string, number> {
  const counts = { removed: 0, unlocked: 0, unblurred: 0 };

  for (const selector of fix.remove) {
    try {
      document.querySelectorAll(selector).forEach((el) => {
        el.remove();
        counts.removed++;
      });
    } catch (e) {
      console.warn("[GoodbyePaywall] bad selector (remove):", selector, e);
    }
  }

  for (const selector of fix.unlockOverflow) {
    try {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        el.style.overflow = "auto";
        el.style.maxHeight = "none";
        el.style.height = "auto";
        counts.unlocked++;
      });
    } catch (e) {
      console.warn("[GoodbyePaywall] bad selector (unlockOverflow):", selector, e);
    }
  }

  for (const selector of fix.unblur) {
    try {
      document.querySelectorAll<HTMLElement>(selector).forEach((el) => {
        el.style.filter = "none";
        el.style.opacity = "1";
        el.style.visibility = "visible";
        el.style.webkitMaskImage = "none";
        el.style.maskImage = "none";
        counts.unblurred++;
      });
    } catch (e) {
      console.warn("[GoodbyePaywall] bad selector (unblur):", selector, e);
    }
  }

  if (fix.unlockBody && document.body) {
    document.body.style.overflow = "auto";
    document.body.style.position = "static";
    document.documentElement.style.overflow = "auto";
  }

  return counts;
}
