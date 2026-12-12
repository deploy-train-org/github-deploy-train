import * as core from '@actions/core';

import GitHub from '../../github.mjs';
import getRequiredInput from '../../get-required-input.mjs';
import RecallDeployTrain from './recall-deploy-train.mjs';

/**
 * Runs recall mode.
 *
 * @returns {Promise<void>}
 */
export default async function runRecallDeployTrain() {
    const recallDeployTrain = new RecallDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        baseBranch: getRequiredInput('base-branch'),
        log: core.info,
    });

    await recallDeployTrain.recall();
}
