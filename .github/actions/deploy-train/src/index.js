import * as core from '@actions/core';
import {
    decoupleTrain,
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

async function depart() {
    const {
        pullRequests,
        branch,
        pullRequestUrl,
    } = await prepareTrainDeparture({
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

async function decouple() {
    await decoupleTrain({
        token: getRequiredInput('token'),
        targetBranch: getRequiredInput('target-branch'),
        failedTrainBranch: getRequiredInput('failed-train-branch'),
        log: core.info,
    });
}

async function run() {
    const mode = getRequiredInput('mode');

    if (mode === 'depart') {
        await depart();

        return;
    }

    if (mode === 'decouple') {
        await decouple();

        return;
    }

    throw new Error(`Unknown mode ${mode}, expected depart or decouple`);
}

try {
    await run();
} catch (error) {
    core.setFailed(error.message);
}
