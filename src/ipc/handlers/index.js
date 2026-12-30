const workerHandlers = require('./workerHandlers');

const authHandlers = require('./authHandlers');
const realEstateHandlers = require('./realEstateHandlers');
const equipmentHandlers = require('./equipmentHandlers');
const healthHandlers = require('./healthHandlers');
const apiHandlers = require('./apiHandlers');
const systemHandlers = require('./systemHandlers');
const valuationHandlers = require('./valuationHandlers');
const wordHandlers = require('./wordHandlers');
const billingHandlers = require('./billingHandlers');

module.exports = {
    authHandlers,
    workerHandlers,
    realEstateHandlers,
    equipmentHandlers,
    healthHandlers,
    apiHandlers,
    systemHandlers,
    valuationHandlers,
    wordHandlers,
    billingHandlers
};
