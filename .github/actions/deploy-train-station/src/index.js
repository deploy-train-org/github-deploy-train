import * as core from '@actions/core';
import {
    createMergedBranch,
    enableAutoMerge,
    listOpenPullRequests,
    openPullRequest,
    removeLabel,
} from './github.mjs';

const pollIntervalMilliseconds = 30 * 1000;

function sleep(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForPullRequests({
    token,
    label,
    maxPullRequests,
    deadline,
}) {
    const pullRequests = (await listOpenPullRequests({
        token,
        label,
    }))
        .sort((first, second) => first.number - second.number)
        .slice(0, maxPullRequests);

    if (pullRequests.length >= maxPullRequests || Date.now() >= deadline) {
        return pullRequests;
    }

    core.info(`${pullRequests.length} of ${maxPullRequests} PRs, waiting`);

    await sleep(pollIntervalMilliseconds);

    return waitForPullRequests({
        token,
        label,
        maxPullRequests,
        deadline,
    });
}

async function run() {
    const token = core.getInput(
        'token',
        {
            required: true,
        },
    );

    const label = core.getInput(
        'label',
        {
            required: true,
        },
    );

    const target = core.getInput(
        'target-branch',
        {
            required: true,
        },
    );

    const maxPullRequests = Number(core.getInput(
        'max-pull-requests',
        {
            required: true,
        },
    ));

    const maxWaitMinutes = Number(core.getInput(
        'max-wait-minutes',
        {
            required: true,
        },
    ));

    const pullRequests = await waitForPullRequests({
        token,
        label,
        maxPullRequests,
        deadline: Date.now() + maxWaitMinutes * 60 * 1000,
    });

    for (const {
        number,
        title,
        branch,
        url,
    } of pullRequests) {
        core.info(`#${number} ${title} (${branch}) ${url}`);
    }

    core.setOutput(
        'pull-requests',
        JSON.stringify(pullRequests),
    );

    if (pullRequests.length === 0) {
        core.info('No eligible PRs');

        return;
    }

    if (pullRequests.length === 1) {
        const [pullRequest] = pullRequests;

        await enableAutoMerge({
            token,
            pullRequestId: pullRequest.id,
        });

        await removeLabel({
            token,
            label,
            pullRequests,
        });

        core.info(`Auto merge enabled on #${pullRequest.number}, no train needed`);
        core.setOutput(
            'pull-request-url',
            pullRequest.url,
        );

        return;
    }

    const name = await createMergedBranch({
        token,
        pullRequests,
    });

    core.info(`Branch ${name} created with ${pullRequests.length} PRs`);
    core.setOutput(
        'branch',
        name,
    );

    const url = await openPullRequest({
        token,
        head: name,
        base: target,
        pullRequests,
    });

    await removeLabel({
        token,
        label,
        pullRequests,
    });

    core.info(`PR opened with auto merge: ${url}`);
    core.setOutput(
        'pull-request-url',
        url,
    );
}

try {
    await run();
} catch (error) {
    core.setFailed(error.message);
}
