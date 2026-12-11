import {
    closeTrain,
    createMergedBranch,
    getPullRequests,
    listEligiblePullRequests,
    mergePullRequest,
    openPullRequest,
} from './github.mjs';

export async function prepareTrainDeparture({
    token,
    label,
    targetBranch,
    pullRequestTitle,
    maxPullRequests,
    maxWaitMinutes,
    log,
}) {
    const {
        pullRequests,
        reason,
    } = await waitForPullRequests({
        token,
        label,
        targetBranch,
        maxPullRequests,
        maxWaitMinutes,
        log,
    });

    for (const {
        number,
        title,
        branch,
        url,
    } of pullRequests) {
        log(`#${number} ${title} (${branch}) ${url}`);
    }

    if (pullRequests.length === 0) {
        log('No eligible PRs');

        return {
            pullRequests,
        };
    }

    log(`Departing, ${reason}`);

    const {
        branch,
        pullRequestUrl,
    } = await boardPullRequests({
        token,
        targetBranch,
        pullRequestTitle,
        pullRequests,
        log,
    });

    return {
        pullRequests,
        branch,
        pullRequestUrl,
    };
}

export async function decoupleTrain({
    token,
    targetBranch,
    failedTrainBranch,
    log,
}) {
    log(`Not implemented yet`);
}

async function boardPullRequests({
    token,
    targetBranch,
    pullRequestTitle,
    pullRequests,
    log,
}) {
    if (pullRequests.length === 1) {
        const [pullRequest] = pullRequests;

        await mergePullRequest({
            token,
            pullRequestId: pullRequest.id,
            number: pullRequest.number,
        });

        log(`No train needed for #${pullRequest.number}`);

        return {
            pullRequestUrl: pullRequest.url,
        };
    }

    const branch = await createMergedBranch({
        token,
        base: targetBranch,
        pullRequests,
    });

    log(`Branch ${branch} created with ${pullRequests.length} PRs`);

    const pullRequestUrl = await openPullRequest({
        token,
        head: branch,
        base: targetBranch,
        pullRequestTitle,
        pullRequests,
    });

    log(`PR opened: ${pullRequestUrl}`);

    return {
        branch,
        pullRequestUrl,
    };
}

const pollIntervalMilliseconds = 30 * 1000;

function sleep(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function waitForPullRequests({
    token,
    label,
    targetBranch,
    maxPullRequests,
    maxWaitMinutes,
    startedAt = Date.now(),
    log,
}) {
    const pullRequests = await listEligiblePullRequests({
        token,
        label,
        targetBranch,
        maxPullRequests,
    });

    if (pullRequests.length === 0) {
        return {
            pullRequests,
            reason: 'no eligible PRs',
        };
    }

    log(`${pullRequests.length} of ${maxPullRequests} PRs`);

    if (pullRequests.length >= maxPullRequests) {
        return {
            pullRequests,
            reason: `max-pull-requests (${maxPullRequests}) reached`,
        };
    }

    if (Date.now() - startedAt >= maxWaitMinutes * 60 * 1000) {
        return {
            pullRequests,
            reason: `max-wait-minutes (${maxWaitMinutes}) elapsed`,
        };
    }

    await sleep(pollIntervalMilliseconds);

    return waitForPullRequests({
        token,
        label,
        targetBranch,
        maxPullRequests,
        maxWaitMinutes,
        startedAt,
        log,
    });
}
