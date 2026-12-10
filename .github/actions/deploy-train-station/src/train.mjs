import {
    createMergedBranch,
    mergePullRequest,
    listOpenPullRequests,
    openPullRequest,
    removeLabel,
} from './github.mjs';

export async function prepareTrainDeparture({
    token,
    label,
    target,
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

    if (pullRequests.length === 1) {
        const [pullRequest] = pullRequests;

        const outcome = await mergePullRequest({
            token,
            pullRequestId: pullRequest.id,
            number: pullRequest.number,
        });

        await removeLabel({
            token,
            label,
            pullRequests,
        });

        log(`#${pullRequest.number} ${outcome}, no train needed`);

        return {
            pullRequests,
            pullRequestUrl: pullRequest.url,
        };
    }

    const branch = await createMergedBranch({
        token,
        pullRequests,
    });

    log(`Branch ${branch} created with ${pullRequests.length} PRs`);

    const pullRequestUrl = await openPullRequest({
        token,
        head: branch,
        base: target,
        pullRequests,
    });

    await removeLabel({
        token,
        label,
        pullRequests,
    });

    log(`PR opened: ${pullRequestUrl}`);

    return {
        pullRequests,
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
    maxPullRequests,
    maxWaitMinutes,
    startedAt = Date.now(),
    log,
}) {
    const pullRequests = (await listOpenPullRequests({
        token,
        label,
    }))
        .sort((first, second) => first.number - second.number)
        .slice(0, maxPullRequests);

    if (pullRequests.length === 0) {
        return {
            pullRequests,
            reason: 'no eligible PRs',
        };
    }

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

    log(`${pullRequests.length} of ${maxPullRequests} PRs, waiting`);

    await sleep(pollIntervalMilliseconds);

    return waitForPullRequests({
        token,
        label,
        maxPullRequests,
        maxWaitMinutes,
        startedAt,
        log,
    });
}
