import * as core from '@actions/core';
import { prepareTrainDeparture } from './train.mjs';

function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

async function run() {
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
