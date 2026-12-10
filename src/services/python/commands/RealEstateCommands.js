class RealEstateCommands {
  constructor(workerService) {
    if (!workerService) {
      throw new Error("WorkerService is required");
    }
    this.worker = workerService;
  }

  async submitReport(recordId, pdfPath = null, approachSelections = null, facilityId = null) {
    return this.worker.sendCommand({
      action: "submit-real-estate-report",
      recordId,
      pdfPath,
      approachSelections,
      facilityId,
    });
  }
}

module.exports = RealEstateCommands;
