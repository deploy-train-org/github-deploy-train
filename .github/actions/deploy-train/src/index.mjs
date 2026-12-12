import * as core from '@actions/core';

import decoupleDeployTrain from './decouple-deploy-train.mjs';
import departDeployTrain from './depart-deploy-train.mjs';

function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

async function depart() {
    const {
        pullRequests,
        branch,
        pullRequestUrl,
    } = await departDeployTrain({
        token: getRequiredInput('token'),
        label: getRequiredInput('label'),
        pullRequestTitle: getRequiredInput('pull-request-title'),
        targetBranch: getRequiredInput('target-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
        log: core.info,
    });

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

async function decouple() {
    await decoupleDeployTrain({
        token: getRequiredInput('token'),
        targetBranch: getRequiredInput('target-branch'),
        failedTrainBranch: getRequiredInput('failed-train-branch'),
        log: core.info,
    });
}

async function run() {
    const mode = getRequiredInput('mode');

    switch (mode) {
        case 'depart':
            return depart();

        case 'decouple':
            return decouple();

        default:
            throw new Error(`Unknown mode ${mode}, expected depart or decouple`);
    }
}

try {
    await run();
} catch (error) {
    core.error(error.stack);
    core.setFailed(error.message);
}
