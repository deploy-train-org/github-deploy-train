import * as core from '@actions/core';
import {
    bisectTrain,
    prepareTrainDeparture,
} from './train.mjs';

function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

async function run() {
    const failedBranch = core.getInput('failed-train-branch');

    if (failedBranch) {
        await bisectTrain({
            token: getRequiredInput('token'),
            target: getRequiredInput('target-branch'),
            failedBranch,
            log: core.info,
        });

        return;
    }

    const {
        pullRequests,
        branch,
        pullRequestUrl,
    } = await prepareTrainDeparture({
        token: getRequiredInput('token'),
        label: getRequiredInput('label'),
        target: getRequiredInput('target-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
        log: core.info,
    });

    core.setOutput(
        'pull-requests',
        JSON.stringify(pullRequests),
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

try {
    await run();
} catch (error) {
    core.setFailed(error.message);
}
