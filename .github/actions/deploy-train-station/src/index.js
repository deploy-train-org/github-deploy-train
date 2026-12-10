import {
    fail,
    info,
    readInputs,
    setBranch,
    setPullRequests,
    setPullRequestUrl,
} from './core.mjs';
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

    info(`${pullRequests.length} of ${maxPullRequests} PRs, waiting`);

    await sleep(pollIntervalMilliseconds);

    return waitForPullRequests({
        token,
        label,
        maxPullRequests,
        deadline,
    });
}

async function run() {
    const {
        token,
        label,
        target,
        maxPullRequests,
        maxWaitMinutes,
    } = readInputs();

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
        info(`#${number} ${title} (${branch}) ${url}`);
    }

    setPullRequests(pullRequests);

    if (pullRequests.length === 0) {
        info('No eligible PRs');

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

        info(`Auto merge enabled on #${pullRequest.number}, no train needed`);
        setPullRequestUrl(pullRequest.url);

        return;
    }

    const name = await createMergedBranch({
        token,
        pullRequests,
    });

    info(`Branch ${name} created with ${pullRequests.length} PRs`);
    setBranch(name);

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

    info(`PR opened with auto merge: ${url}`);
    setPullRequestUrl(url);
}

try {
    await run();
} catch (error) {
    fail(error);
}
