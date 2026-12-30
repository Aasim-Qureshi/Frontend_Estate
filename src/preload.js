const { contextBridge, ipcRenderer, webUtils } = require("electron");

function safeInvoke(channel, ...args) {
  return ipcRenderer.invoke(channel, ...args).catch((err) => {
    if (err && typeof err.message === "string") {
      // Strip Electron IPC prefix
      err.message = err.message.replace(
        new RegExp(`^Error invoking remote method '${channel}':\\s*`),
        "",
      );

      // Strip redundant "Error: " if present
      err.message = err.message.replace(/^Error:\s*/, "");
    }

    throw err;
  });
}

contextBridge.exposeInMainWorld("electronAPI", {
  platform: process.platform,
  versions: process.versions,

  // Auth / Taqeem session
  login: (credentials) => safeInvoke("login", credentials),
  publicLogin: (isAuth) => safeInvoke("public-login", isAuth),
  submitOtp: (otp) => safeInvoke("submit-otp", otp),
  checkStatus: () => safeInvoke("check-status"),
  getCompanies: () => safeInvoke("get-companies"),
  // Full Fetch: creates a Taqeem draft report for the company to read its type.
  detectCompanyType: (facilityId) => safeInvoke("detect-company-type", facilityId),
  getTaqeemProfile: () => safeInvoke("get-profile"),
  navigateToCompany: (company) => safeInvoke("navigate-to-company", company),
  register: (userData) => safeInvoke("register", userData),
  openTaqeemLogin: (opts = {}) => safeInvoke("open-taqeem-login", opts),

  // Refresh token (stored as HttpOnly session cookie by default)
  setRefreshToken: (token, opts = {}) => {
    const payload = Object.assign(
      {
        baseUrl: opts.baseUrl || "http://167.71.231.64:3000",
        token,
        name: opts.name || "refreshToken",
        path: opts.path || "/",
        maxAgeDays: typeof opts.maxAgeDays === "number" ? opts.maxAgeDays : 7,
        sessionOnly: opts.sessionOnly !== false,
        sameSite: opts.sameSite || "lax",
        secure:
          typeof opts.secure === "boolean"
            ? opts.secure
            : process.env.NODE_ENV === "production",
        httpOnly: typeof opts.httpOnly === "boolean" ? opts.httpOnly : true,
      },
      opts,
    );
    return safeInvoke("auth-set-refresh-token", payload);
  },
  clearRefreshToken: (opts = {}) => {
    const payload = {
      baseUrl: opts.baseUrl || "http://167.71.231.64:3000",
      name: opts.name || "refreshToken",
    };
    return safeInvoke("auth-clear-refresh-token", payload);
  },
  clearPersistedAuthState: () => safeInvoke("auth-clear-persisted-state"),
  getToken: () => safeInvoke("get-token"),

  onAuthExpired: (callback) => {
    if (typeof callback !== "function") return () => {};
    const subscription = (event, data) => callback(data);
    ipcRenderer.on("auth-expired", subscription);
    return () => {
      ipcRenderer.removeListener("auth-expired", subscription);
    };
  },

  // Equipment upload
  listEquipmentReports: () => safeInvoke("list-equipment-reports"),
  submitEquipmentStep1: (recordId, facilityId = null, assetsMode = "manual") =>
    safeInvoke("submit-equipment-step1", recordId, facilityId, assetsMode),

  // Real estate upload
  submitRealEstateReport: (recordId, pdfPath = null, approachSelections = null, facilityId = null) =>
    safeInvoke("submit-real-estate-report", recordId, pdfPath, approachSelections, facilityId),
  downloadRealEstatePdf: (reportId) =>
    safeInvoke("download-real-estate-pdf", reportId),

  // Points: would this action go through? (read only; the hold happens inside the submit)
  checkBilling: (action = "re-submit", quantity = 1) =>
    safeInvoke("billing-check", action, quantity),
  // Packages and points are bought on the Spark Vision website: opens it in the browser.
  openBillingPage: () => safeInvoke("billing-open-page"),

  // Files and dialogs
  getFileAbsolutePath: (file) => {
    try {
      return webUtils.getPathForFile(file);
    } catch (error) {
      console.error("Failed to get file path:", error);
      return null;
    }
  },
  showOpenDialog: () => safeInvoke("show-open-dialog"),
  showOpenDialogWord: () => safeInvoke("show-open-dialog-word"),
  showOpenDialogImages: () => safeInvoke("show-open-dialog-images"),
  selectFolder: () => safeInvoke("select-folder"),

  // Health, API proxy, system
  checkHealth: () => safeInvoke("check-server-health"),
  apiRequest: (method, url, data = {}, headers = {}) =>
    safeInvoke("api-request", { method, url, data, headers }),
  readRam: () => safeInvoke("read-ram"),

  // Valuation system
  createValuationFolders: (payload) =>
    safeInvoke("valuation-create-folders", payload),
  updateValuationCalc: (payload) =>
    safeInvoke("valuation-update-calc", payload),
  createValuationDocx: (payload) =>
    safeInvoke("valuation-create-docx", payload),
  generateValuationValueCalcs: (payload) =>
    safeInvoke("valuation-value-calcs", payload),
  appendValuationPreviewImages: (payload) =>
    safeInvoke("valuation-append-preview-images", payload),
  appendValuationRegistrationCertificates: (payload) =>
    safeInvoke("valuation-append-registration-certificates", payload),

  // Word utilities
  copyWordFile: (payload) => safeInvoke("word-copy-files", payload),

  // External links and images
  openExternal: (url) => safeInvoke("open-external", url),
  openWebWindow: (payload) => safeInvoke("open-web-window", payload),
  downloadImage: (url, filename) =>
    safeInvoke("download-image", { url, filename }),
  showImageWindow: (url) => safeInvoke("show-image-window", url),
});
