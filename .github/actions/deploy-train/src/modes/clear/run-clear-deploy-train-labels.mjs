import * as core from '@actions/core';

import GitHub from '../../github.mjs';
import getRequiredInput from '../../get-required-input.mjs';
import ClearDeployTrainLabels from './clear-deploy-train-labels.mjs';

/**
 * Runs clear-labels mode.
 *
 * @returns {Promise<void>}
 */
export default async function runClearDeployTrainLabels() {
    const clearDeployTrainLabels = new ClearDeployTrainLabels({
        github: new GitHub(getRequiredInput('token')),
        baseBranch: getRequiredInput('base-branch'),
        log: core.info,
    });

    await clearDeployTrainLabels.clearLabels();
}
