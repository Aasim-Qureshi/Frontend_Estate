const pythonAPI = require("../../services/python/PythonAPI");

const equipmentHandlers = {
  // Dummy equipment records served by the Python worker.
  async handleListReports() {
    try {
      return await pythonAPI.equipment.listReports();
    } catch (err) {
      console.error("[MAIN] List equipment reports error:", err && err.stack ? err.stack : err);
      return { status: "FAILED", error: err.message || String(err) };
    }
  },

  // Fill Step 1 of the Taqeem form for one equipment record.
  async handleSubmitStep1(event, recordId, facilityId = null, assetsMode = "manual") {
    try {
      console.log("[MAIN] Received equipment step 1 request:", recordId, facilityId);
      const result = await pythonAPI.equipment.submitStep1(recordId, facilityId, assetsMode);
      console.log("[MAIN] Equipment step 1 result:", result);
      return result;
    } catch (err) {
      console.error("[MAIN] Equipment step 1 error:", err && err.stack ? err.stack : err);
      return { status: "FAILED", error: err.message || String(err) };
    }
  },
};

module.exports = equipmentHandlers;
