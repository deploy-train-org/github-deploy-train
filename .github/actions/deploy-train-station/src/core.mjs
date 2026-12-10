import * as core from '@actions/core';

function getRequiredInput(name) {
    return core.getInput(
        name,
        {
            required: true,
        },
    );
}

export function readInputs() {
    return {
        token: getRequiredInput('token'),
        label: getRequiredInput('label'),
        target: getRequiredInput('target-branch'),
        maxPullRequests: Number(getRequiredInput('max-pull-requests')),
        maxWaitMinutes: Number(getRequiredInput('max-wait-minutes')),
    };
}

export function info(message) {
    core.info(message);
}

export function setPullRequests(pullRequests) {
    core.setOutput(
        'pull-requests',
        JSON.stringify(pullRequests),
    );
}

export function setBranch(branch) {
    core.setOutput(
        'branch',
        branch,
    );
}

export function setPullRequestUrl(url) {
    core.setOutput(
        'pull-request-url',
        url,
    );
}

export function fail(error) {
    core.setFailed(error.message);
}
