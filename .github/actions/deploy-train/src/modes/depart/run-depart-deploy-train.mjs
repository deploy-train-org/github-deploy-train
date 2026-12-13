import * as core from '@actions/core';

import GitHub from '../../github.mjs';
import getRequiredInput from '../../get-required-input.mjs';
import DepartDeployTrain from './depart-deploy-train.mjs';

/**
 * Runs depart mode and sets the outputs.
 *
 * @returns {Promise<void>}
 */
export default async function runDepartDeployTrain() {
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
        failedPullRequests,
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

    if (!pullRequestUrl && failedPullRequests.length > 0) {
        core.setFailed(`No PR could be merged, ${failedPullRequests.length} failed`);
    }
}
