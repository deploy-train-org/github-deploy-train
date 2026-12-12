import * as core from '@actions/core';

import GitHub from './github.mjs';
import DecoupleDeployTrain from './decouple-deploy-train.mjs';
import DepartDeployTrain from './depart-deploy-train.mjs';
import RecallDeployTrain from './recall-deploy-train.mjs';
import ClearDeployTrainLabels from './clear-deploy-train-labels.mjs';

/**
 * Reads a required action input.
 *
 * @param {string} name Input name.
 * @returns {string}
 */
function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

/**
 * Runs depart mode and sets the outputs.
 *
 * @returns {Promise<void>}
 */
async function depart() {
    const departDeployTrain = new DepartDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        label: getRequiredInput('label'),
        pullRequestTitle: getRequiredInput('pull-request-title'),
        baseBranch: getRequiredInput('base-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
        log: core.info,
    });

    const {
        pullRequests,
        branch,
        pullRequestUrl,
    } = await departDeployTrain.depart();

    core.setOutput(
        'pull-requests',
        JSON.stringify(pullRequests.map(pullRequest => ({
            nodeId: pullRequest.getNodeId(),
            number: pullRequest.getNumber(),
            title: pullRequest.getTitle(),
            url: pullRequest.getUrl(),
            sha: pullRequest.getSha(),
            branch: pullRequest.getBranch(),
            mergeable: pullRequest.getMergeable(),
            hasAutoMerge: pullRequest.getHasAutoMerge(),
        }))),
    );

    if (branch) {
        core.setOutput(
            'branch',
            branch,
        );
    }

    if (pullRequestUrl) {
        core.setOutput(
            'pull-request-url',
            pullRequestUrl,
        );
    }
}

/**
 * Runs decouple mode.
 *
 * @returns {Promise<void>}
 */
async function decouple() {
    const decoupleDeployTrain = new DecoupleDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        baseBranch: getRequiredInput('base-branch'),
        failedTrainBranch: getRequiredInput('failed-train-branch'),
        pullRequestTitle: getRequiredInput('pull-request-title'),
        decoupleFactor: Number(getRequiredInput('decouple-factor')),
        log: core.info,
    });

    await decoupleDeployTrain.decouple();
}

/**
 * Runs recall mode.
 *
 * @returns {Promise<void>}
 */
async function recall() {
    const recallDeployTrain = new RecallDeployTrain({
        github: new GitHub(getRequiredInput('token')),
        baseBranch: getRequiredInput('base-branch'),
        log: core.info,
    });

    await recallDeployTrain.recall();
}

/**
 * Runs clear mode.
 *
 * @returns {Promise<void>}
 */
async function clear() {
    const clearDeployTrainLabels = new ClearDeployTrainLabels({
        github: new GitHub(getRequiredInput('token')),
        label: getRequiredInput('label'),
        log: core.info,
    });

    await clearDeployTrainLabels.clear(Number(getRequiredInput('pull-request-number')));
}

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
            return depart();

        case 'decouple':
            return decouple();

        case 'recall':
            return recall();

        case 'clear':
            return clear();

        default:
            throw new Error(`Unknown mode ${mode}, expected depart, decouple, recall or clear`);
    }
}

try {
    await run();
} catch (error) {
    core.error(error.stack);
    core.setFailed(error.message);
}
