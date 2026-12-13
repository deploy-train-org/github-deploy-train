import * as core from '@actions/core';

import GitHub from '../../github.mjs';
import getRequiredInput from '../../get-required-input.mjs';
import DepartDeployTrain from './depart-deploy-train.mjs';

/**
 * Runs depart mode.
 *
 * @returns {Promise<void>}
 */
export default async function runDepartDeployTrain() {
    const departDeployTrain = new DepartDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        label: getRequiredInput('label'),
        pullRequestTitle: getRequiredInput('depart-pull-request-title'),
        baseBranch: getRequiredInput('base-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
        log: core.info,
    });

    await departDeployTrain.depart();
}
