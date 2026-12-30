const { ipcMain } = require("electron");

let authHandlers,
  realEstateHandlers,
  equipmentHandlers,
  workerHandlers,
  healthHandlers,
  apiHandlers,
  systemHandlers,
  valuationHandlers,
  wordHandlers,
  billingHandlers;

try {
  const handlers = require("./handlers");
  authHandlers = handlers.authHandlers;
  realEstateHandlers = handlers.realEstateHandlers;
  equipmentHandlers = handlers.equipmentHandlers;
  workerHandlers = handlers.workerHandlers;
  healthHandlers = handlers.healthHandlers;
  apiHandlers = handlers.apiHandlers;
  systemHandlers = handlers.systemHandlers;
  valuationHandlers = handlers.valuationHandlers;
  wordHandlers = handlers.wordHandlers;
  billingHandlers = handlers.billingHandlers;
  console.log("[IPC] All handler modules loaded successfully");
} catch (error) {
  console.error("[IPC] ERROR loading handlers:", error);
  throw error;
}

function registerIpcHandlers() {
  // Clear any existing handlers first to avoid duplicates
  try {
    ipcMain.removeHandler("api-request");
    ipcMain.removeHandler("read-ram");
    ipcMain.removeHandler("open-external");
    ipcMain.removeHandler("open-web-window");
    ipcMain.removeHandler("download-image");
    ipcMain.removeHandler("show-image-window");
    ipcMain.removeHandler("get-profile");
  } catch (err) {
    // Ignore errors if handlers don't exist
  }

  // Helper function to safely register handlers
  const safeHandle = (channel, handler, handlerName) => {
    if (handler && typeof handler === "function") {
      try {
        ipcMain.handle(channel, handler);
        return true;
      } catch (err) {
        console.error(
          `[IPC] ERROR registering handler '${handlerName}' for channel '${channel}':`,
          err,
        );
        return false;
      }
    } else {
      console.error(
        `[IPC] ERROR: Handler '${handlerName}' for channel '${channel}' is not a function or is undefined`,
      );
      return false;
    }
  };

  // Auth handlers
  if (authHandlers) {
    safeHandle("login", authHandlers.handleLogin, "authHandlers.handleLogin");
    safeHandle(
      "public-login",
      authHandlers.handlePublicLogin,
      "authHandlers.handlePublicLogin",
    );
    safeHandle(
      "submit-otp",
      authHandlers.handleSubmitOtp,
      "authHandlers.handleSubmitOtp",
    );
    safeHandle(
      "check-status",
      authHandlers.handleCheckStatus,
      "authHandlers.handleCheckStatus",
    );
    safeHandle(
      "get-companies",
      authHandlers.handleGetCompanies,
      "authHandlers.handleGetCompanies",
    );
    safeHandle(
      "detect-company-type",
      authHandlers.handleDetectCompanyType,
      "authHandlers.handleDetectCompanyType",
    );
    safeHandle(
      "get-profile",
      authHandlers.handleGetProfile,
      "authHandlers.handleGetProfile",
    );
    safeHandle(
      "navigate-to-company",
      authHandlers.handleNavigateToCompany,
      "authHandlers.handleNavigateToCompany",
    );
    safeHandle(
      "register",
      authHandlers.handleRegister,
      "authHandlers.handleRegister",
    );
    safeHandle(
      "auth-set-refresh-token",
      authHandlers.handleSetRefreshToken,
      "authHandlers.handleSetRefreshToken",
    );
    safeHandle(
      "auth-clear-refresh-token",
      authHandlers.handleClearRefreshToken,
      "authHandlers.handleClearRefreshToken",
    );
    safeHandle(
      "auth-clear-persisted-state",
      authHandlers.handleClearPersistedAuthState,
      "authHandlers.handleClearPersistedAuthState"
    );
    safeHandle(
      "get-token",
      authHandlers.getRefreshToken,
      "authHandlers.getRefreshToken",
    );
    safeHandle(
      "open-taqeem-login",
      authHandlers.handleOpenTaqeemLogin,
      "authHandlers.handleOpenTaqeemLogin",
    );
  }

  // Worker handlers
  if (workerHandlers) {
    safeHandle(
      "ping-worker",
      workerHandlers.handlePing,
      "workerHandlers.handlePing",
    );
    safeHandle(
      "worker-status",
      workerHandlers.handleWorkerStatus,
      "workerHandlers.handleWorkerStatus",
    );
    safeHandle(
      "show-open-dialog",
      workerHandlers.showOpenDialog,
      "workerHandlers.showOpenDialog",
    );
    safeHandle(
      "show-open-dialog-word",
      workerHandlers.showOpenDialogWord,
      "workerHandlers.showOpenDialogWord",
    );
    safeHandle(
      "show-open-dialog-images",
      workerHandlers.showOpenDialogImages,
      "workerHandlers.showOpenDialogImages",
    );
    safeHandle(
      "select-folder",
      workerHandlers.selectFolder,
      "workerHandlers.selectFolder",
    );
    safeHandle(
      "open-external",
      workerHandlers.openExternal,
      "workerHandlers.openExternal",
    );
    safeHandle(
      "open-web-window",
      workerHandlers.openWebWindow,
      "workerHandlers.openWebWindow",
    );
    safeHandle(
      "download-image",
      workerHandlers.downloadImage,
      "workerHandlers.downloadImage",
    );
    safeHandle(
      "show-image-window",
      workerHandlers.showImageWindow,
      "workerHandlers.showImageWindow",
    );
  } else {
    console.error("[IPC] ERROR: workerHandlers not found!");
  }

  //Health handlers
  ipcMain.handle("check-server-health", healthHandlers.handleHealth);

  // API handlers
  safeHandle(
    "api-request",
    apiHandlers?.handleApiRequest,
    "apiHandlers.handleApiRequest",
  );

  // System info handlers
  safeHandle(
    "read-ram",
    systemHandlers?.handleReadRam,
    "systemHandlers.handleReadRam",
  );

  // Valuation system
  ipcMain.handle(
    "valuation-create-folders",
    valuationHandlers.handleCreateFolders,
  );
  ipcMain.handle("valuation-update-calc", valuationHandlers.handleUpdateCalc);
  ipcMain.handle("valuation-create-docx", valuationHandlers.handleCreateDocx);
  ipcMain.handle(
    "valuation-value-calcs",
    valuationHandlers.handleValueCalculations,
  );
  ipcMain.handle(
    "valuation-append-preview-images",
    valuationHandlers.handleAppendPreviewImages,
  );

  // Equipment upload
  ipcMain.handle("list-equipment-reports", equipmentHandlers.handleListReports);
  ipcMain.handle("submit-equipment-step1", equipmentHandlers.handleSubmitStep1);

  // Real estate upload
  ipcMain.handle("submit-real-estate-report", realEstateHandlers.handleSubmitReport);
  ipcMain.handle("download-real-estate-pdf", realEstateHandlers.handleDownloadPdf);
  // Points: asked before a submission starts (the hold itself happens inside the submit handler)
  ipcMain.handle("billing-check", billingHandlers.handleCheck);
  ipcMain.handle("billing-open-page", billingHandlers.handleOpenPage);
  ipcMain.handle(
    "valuation-append-registration-certificates",
    valuationHandlers.handleAppendRegistrationCertificates,
  );

  // Word utilities
  ipcMain.handle("word-copy-files", wordHandlers.handleCopyWordFile);

  console.log("[IPC] All handlers registered");
}

function unregisterIpcHandlers() {
  [
    // auth
    "login", "public-login", "submit-otp", "check-status", "get-companies", "detect-company-type",
    "get-profile", "navigate-to-company", "register", "open-taqeem-login",
    // equipment
    "list-equipment-reports", "submit-equipment-step1",
    // real estate
    "submit-real-estate-report", "download-real-estate-pdf", "billing-check", "billing-open-page",
    // worker / dialogs
    "ping-worker", "worker-status", "show-open-dialog", "show-open-dialog-word",
    "show-open-dialog-images", "select-folder", "open-external", "open-web-window",
    "download-image", "show-image-window",
    // misc
    "api-request", "check-server-health", "read-ram",
    // valuation + word
    "valuation-create-folders", "valuation-update-calc", "valuation-create-docx",
    "valuation-value-calcs", "valuation-append-preview-images",
    "valuation-append-registration-certificates", "word-copy-files",
  ].forEach((channel) => ipcMain.removeHandler(channel));

  console.log("[IPC] All handlers unregistered");
}

module.exports = {
  registerIpcHandlers,
  unregisterIpcHandlers,
};
