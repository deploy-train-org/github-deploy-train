import * as core from '@actions/core';

import getRequiredInput from './get-required-input.mjs';
import runClearDeployTrainLabels from './modes/clear/run-clear-deploy-train-labels.mjs';
import runDecoupleDeployTrain from './modes/decouple/run-decouple-deploy-train.mjs';
import runDepartDeployTrain from './modes/depart/run-depart-deploy-train.mjs';
import runRecallDeployTrain from './modes/recall/run-recall-deploy-train.mjs';

/**
 * Runs the mode given by the input.
 *
 * @returns {Promise<void>}
 * @throws {Error} When the mode is unknown.
 */
async function run() {
    const mode = getRequiredInput('mode');

    switch (mode) {
        case 'depart':
            return runDepartDeployTrain();

        case 'decouple':
            return runDecoupleDeployTrain();

        case 'recall':
            return runRecallDeployTrain();

        case 'clear-labels':
            return runClearDeployTrainLabels();

        default:
            throw new Error(`Unknown mode ${mode}, expected depart, decouple, recall or clear-labels`);
    }
}

try {
    await run();
} catch (error) {
    core.error(error.stack);
    core.setFailed(error.message);
}
