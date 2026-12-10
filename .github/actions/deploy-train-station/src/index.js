import * as core from '@actions/core';
import {
    createMergedBranch,
    listOpenPullRequests,
    openPullRequest,
} from './github.mjs';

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

    const mergeMethod = core.getInput(
        'merge-method',
        {
            required: true,
        },
    );

    const pullRequests = await listOpenPullRequests({
        token,
        label,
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
        mergeMethod,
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
