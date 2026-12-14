const workerHandlers = require('./workerHandlers');

const authHandlers = require('./authHandlers');
const realEstateHandlers = require('./realEstateHandlers');
const equipmentHandlers = require('./equipmentHandlers');
const healthHandlers = require('./healthHandlers');
const packageHandlers = require('./packageHandlers');
const systemHandlers = require('./systemHandlers');
const valuationHandlers = require('./valuationHandlers');
const wordHandlers = require('./wordHandlers');

module.exports = {
    authHandlers,
    workerHandlers,
    realEstateHandlers,
    equipmentHandlers,
    healthHandlers,
    packageHandlers,
    systemHandlers,
    valuationHandlers,
    wordHandlers
};
