class EquipmentCommands {
  constructor(workerService) {
    if (!workerService) {
      throw new Error("WorkerService is required");
    }
    this.worker = workerService;
  }

  async listReports() {
    return this.worker.sendCommand({ action: "list-equipment-reports" });
  }

  async submitStep1(recordId, facilityId = null, assetsMode = "manual") {
    return this.worker.sendCommand({
      action: "submit-equipment-step1",
      recordId,
      facilityId,
      assetsMode,
    });
  }
}

module.exports = EquipmentCommands;
