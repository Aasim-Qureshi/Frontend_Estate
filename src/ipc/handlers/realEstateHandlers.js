const pythonAPI = require("../../services/python/PythonAPI");
const fs = require("fs");
const path = require("path");
const { app, net } = require("electron");
const { buildAuthHeadersForBaseUrl, getSparkVisionBaseUrl } = require("./apiHandlers");
const billingHandlers = require("./billingHandlers");

const PDF_TIMEOUT_MS = 120000; // the backend renders the PDF on demand
const PDF_HTTP_ERRORS = {
  401: "Not logged in or session expired (please log in again)",
  403: "No permission to download this report (reports.download) or account blocked",
  404: "Report not found or not accessible to this account",
  429: "Too many PDF requests, try again in a minute",
};

const realEstateHandlers = {
  // Fill the Taqeem form for one real-estate record through the Python worker.
  async handleSubmitReport(event, recordId, pdfPath = null, approachSelections = null, facilityId = null) {
    // Points are reserved BEFORE the worker starts: when they are refused, nothing runs.
    // Afterwards the hold is settled to what was really submitted (1 asset, or 0 on any failure).
    const held = await billingHandlers.hold({ transactionId: recordId });
    if (!held.ok) {
      console.warn("[MAIN] Real estate submit not started (billing):", held.code);
      const { ok, ...refusal } = held;
      return { status: "FAILED", step: "billing", ...refusal };
    }

    let submitted = 0;
    try {
      console.log("[MAIN] Received real estate form fill request:", recordId, pdfPath, facilityId);
      const result = await pythonAPI.realEstate.submitReport(
        recordId, pdfPath, approachSelections, facilityId,
      );
      console.log("[MAIN] Real estate form fill result:", result);
      if (String(result?.status ?? "").toUpperCase() === "SUCCESS") submitted = 1;
      return result;
    } catch (err) {
      console.error("[MAIN] Real estate form fill error:", err && err.stack ? err.stack : err);
      return { status: "FAILED", error: err.message || String(err) };
    } finally {
      await billingHandlers.settle(held.runId, submitted);
    }
  },

  // Download the generated report PDF to a temp folder and return its path.
  // The backend (Spark Vision) is cookie-session based: replay the sv_identity /
  // sv_session cookies saved at login. The user also needs the reports.download grant.
  async handleDownloadPdf(event, reportId) {
    const base = getSparkVisionBaseUrl();
    const url = `${base}/api/transactions/${encodeURIComponent(reportId)}/pdf?disposition=attachment`;
    try {
      const headers = await buildAuthHeadersForBaseUrl(base, "GET");
      const res = await net.fetch(url, {
        headers: { ...headers, Accept: "application/pdf" },
        signal: AbortSignal.timeout(PDF_TIMEOUT_MS),
      });

      if (!res.ok) {
        const body = (await res.text().catch(() => "")).slice(0, 300);
        console.error(`[MAIN] Download real estate PDF: HTTP ${res.status} from ${url} - ${body}`);
        let message = "";
        try { message = JSON.parse(body)?.message || ""; } catch (_) { /* not JSON */ }
        return {
          status: "FAILED",
          httpStatus: res.status,
          error: `${PDF_HTTP_ERRORS[res.status] || `HTTP ${res.status}`}${message ? `: ${message}` : ""}`,
        };
      }

      const disposition = res.headers.get("Content-Disposition") || "";
      const match = disposition.match(/filename="?([^"]+)"?/i);
      const filename = match ? match[1] : `transaction-${reportId}.pdf`;

      const buffer = Buffer.from(await res.arrayBuffer());

      const downloadDir = path.join(app.getPath("temp"), "taqeem-real-estate-pdfs");
      if (!fs.existsSync(downloadDir)) {
        fs.mkdirSync(downloadDir, { recursive: true });
      }

      const filePath = path.join(downloadDir, `${reportId}-${filename}`);
      fs.writeFileSync(filePath, buffer);

      return { status: "SUCCESS", filePath, filename };
    } catch (err) {
      console.error("[MAIN] Download real estate PDF error:", err && err.stack ? err.stack : err);
      return { status: "FAILED", error: err.name === "TimeoutError" ? "PDF generation timed out" : err.message || String(err) };
    }
  },
};

module.exports = realEstateHandlers;
