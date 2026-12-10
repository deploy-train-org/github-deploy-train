import * as actions from '@actions/core';
import { departTrain } from './core.mjs';

function getRequiredInput(name) {
    return actions.getInput(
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
    } = await departTrain({
        token: getRequiredInput('token'),
        label: getRequiredInput('label'),
        target: getRequiredInput('target-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
        log: actions.info,
    });

    actions.setOutput(
        'pull-requests',
        JSON.stringify(pullRequests),
    );

    if (branch) {
        actions.setOutput(
            'branch',
            branch,
        );
    }

    if (pullRequestUrl) {
        actions.setOutput(
            'pull-request-url',
            pullRequestUrl,
        );
    }
}

try {
    await run();
} catch (error) {
    actions.setFailed(error.message);
}
