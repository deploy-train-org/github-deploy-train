import * as core from '@actions/core';

import GitHub from '../../github.mjs';
import getRequiredInput from '../../get-required-input.mjs';
import DecoupleDeployTrain from './decouple-deploy-train.mjs';

/**
 * Runs decouple mode.
 *
 * @returns {Promise<void>}
 */
export default async function runDecoupleDeployTrain() {
    const decoupleDeployTrain = new DecoupleDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        baseBranch: getRequiredInput('base-branch'),
        failedTrainBranch: core.getInput('failed-train-branch') || null,
        pullRequestTitle: getRequiredInput('pull-request-title'),
        decoupleFactor: Number(getRequiredInput('decouple-factor')),
        log: core.info,
    });

    await decoupleDeployTrain.decouple();
}
