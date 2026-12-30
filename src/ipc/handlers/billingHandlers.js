// main process - billingHandlers.js
//
// Points for the desktop uploader. Billing lives on Spark Vision (cookie session):
//   check  - would this action go through? (read only, for the screen to warn early)
//   hold   - reserve the points BEFORE a submission starts (402 when short)
//   settle - say how many assets were really submitted; 0 gives every point back
//
// The hold and settle happen here in the main process, around the Python worker, so the
// screen cannot skip them by accident. Users with no Spark Vision login (Taqeem-only
// guests) have no company and no wallet: nothing is held for them.
const { randomUUID } = require("crypto");
const { shell } = require("electron");
const { callSparkVision, hasSparkVisionSession } = require("./apiHandlers");

const BASE = "/api/company/billing";
// Packages and points are bought on the Spark Vision website, never in this app.
const SPARK_VISION_WEB_URL = "https://www.sparkvision.sa";
const billingPageUrl = () =>
  `${(process.env.SPARK_VISION_WEB_URL || SPARK_VISION_WEB_URL).replace(/\/$/, "")}/company?tab=billing`;
const RE_SUBMIT = "re-submit";
const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

// Pulls what the screen needs out of a billing refusal (HTTP 402, error "billing_<reason>").
const refusalFrom = (data) => {
  const code = String(data?.error || "");
  return {
    reason: code.startsWith("billing_") ? code.slice("billing_".length) : "insufficient_points",
    actionId: data?.details?.actionId || RE_SUBMIT,
    points: Number(data?.details?.points ?? 0),
    balance: Number(data?.details?.balance ?? 0),
  };
};

const billingHandlers = {
  // Asked when the user queues a submission, so a shortage is shown before any work starts.
  // Any problem with the check itself lets them continue: the hold is the real gate.
  async check(action = RE_SUBMIT, quantity = 1) {
    if (!(await hasSparkVisionSession())) return { allowed: true, billed: false };
    try {
      const n = Math.max(1, Math.floor(Number(quantity) || 1));
      const res = await callSparkVision(
        "GET",
        `${BASE}/check?action=${encodeURIComponent(action)}&quantity=${n}`,
      );
      if (res.status !== 200) return { allowed: true, billed: true, unchecked: true };
      const body = res.data || {};
      return {
        allowed: body.allowed !== false,
        billed: true,
        reason: body.reason ?? null,
        actionId: action,
        points: Number(body.points ?? 0),
        balance: Number(body.balance ?? 0),
        // false while Spark Vision billing is switched off (then the balance means nothing)
        charging: body.charging !== false,
      };
    } catch (err) {
      console.warn("[Billing] check failed:", err?.message || err);
      return { allowed: true, billed: true, unchecked: true };
    }
  },

  // Reserves the points for one run. { ok: true, runId } -> go ahead and call settle() afterwards.
  // { ok: false, code, error, ... } -> do NOT start the run.
  async hold({ transactionId, quantity = 1 }) {
    if (!(await hasSparkVisionSession())) return { ok: true, billed: false };

    const runId = randomUUID();
    let res;
    try {
      res = await callSparkVision("POST", `${BASE}/holds`, {
        action: RE_SUBMIT,
        quantity,
        transactionId: String(transactionId),
        runId,
      });
    } catch (err) {
      console.error("[Billing] hold failed:", err?.message || err);
      return {
        ok: false,
        code: "BILLING_UNREACHABLE",
        error: "Could not reach the billing service. Check your connection and try again.",
      };
    }

    if (res.status === 200 || res.status === 201) {
      return { ok: true, billed: true, runId, points: Number(res.data?.points ?? 0) };
    }
    if (res.status === 402) {
      return {
        ok: false,
        code: "BILLING_REFUSED",
        error: res.data?.message || "Not enough points for this submission.",
        ...refusalFrom(res.data),
      };
    }
    if (res.status === 401 || res.status === 403) {
      return { ok: false, code: "LOGIN_REQUIRED", error: "Please sign in again to continue." };
    }
    if (res.status === 404) {
      return { ok: false, code: "NOT_FOUND", error: "This report was not found for your company." };
    }
    if (res.status === 429) {
      return { ok: false, code: "BILLING_BUSY", error: "Too many requests. Try again in a minute." };
    }
    return {
      ok: false,
      code: "BILLING_ERROR",
      error: res.data?.message || `Billing service error (HTTP ${res.status}).`,
    };
  },

  // Says how many assets were really submitted (0 = none, everything is given back). Never
  // throws and never masks the run's own result. If it cannot get through, the server
  // releases the hold by itself after a while.
  async settle(runId, submitted) {
    if (!runId) return null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        const res = await callSparkVision(
          "POST",
          `${BASE}/holds/${encodeURIComponent(runId)}/settle`,
          { submitted },
        );
        if (res.status < 500 && res.status !== 429) return res.data;
      } catch (err) {
        console.warn("[Billing] settle failed:", err?.message || err);
      }
      if (attempt < 2) await sleep(1500);
    }
    console.error(`[Billing] Could not settle ${runId}; the server will release the hold.`);
    return null;
  },

  // IPC: billing-check
  async handleCheck(event, action, quantity) {
    return billingHandlers.check(action, quantity);
  },

  // IPC: billing-open-page - opens Billing & points on the Spark Vision website in the browser.
  async handleOpenPage() {
    try {
      await shell.openExternal(billingPageUrl());
      return { status: "SUCCESS" };
    } catch (err) {
      console.error("[Billing] Could not open the billing page:", err?.message || err);
      return { status: "ERROR", error: err?.message || String(err) };
    }
  },
};

module.exports = billingHandlers;
