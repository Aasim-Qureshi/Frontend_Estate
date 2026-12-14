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

  async submitStep1(recordId, facilityId = null) {
    return this.worker.sendCommand({
      action: "submit-equipment-step1",
      recordId,
      facilityId,
    });
  }
}

module.exports = EquipmentCommands;
