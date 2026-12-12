
import {
    createMergedBranch,
    listEligiblePullRequests,
    enableAutoMergePullRequest,
    openPullRequest,
} from './github.mjs';

export default async function departDeployTrain({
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

    for (const pullRequest of pullRequests) {
        log(`#${pullRequest.getNumber()} ${pullRequest.getTitle()} (${pullRequest.getBranch()}) ${pullRequest.getUrl()}`);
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

    await sleep(30 * 1000);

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

function sleep(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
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

        await enableAutoMergePullRequest({
            token,
            pullRequestNodeId: pullRequest.getNodeId(),
        });

        log(`No train needed for #${pullRequest.getNumber()}`);

        return {
            pullRequestUrl: pullRequest.getUrl(),
        };
    }

    const branch = await createMergedBranch({
        token,
        base: targetBranch,
        pullRequests,
    });

    log(`Branch ${branch} created with ${pullRequests.length} PRs`);

    const pullRequestBody = pullRequests
        .map(pullRequest => `- #${pullRequest.getNumber()} ${pullRequest.getTitle()}`)
        .join('\n');

    const openedPullRequest = await openPullRequest({
        token,
        head: branch,
        base: targetBranch,
        pullRequestTitle,
        pullRequestBody,
    });

    await enableAutoMergePullRequest({
        token,
        pullRequestNodeId: openedPullRequest.getNodeId(),
    });

    log(`PR opened: ${openedPullRequest.getUrl()}`);

    return {
        branch,
        pullRequestUrl: openedPullRequest.getUrl(),
    };
}
