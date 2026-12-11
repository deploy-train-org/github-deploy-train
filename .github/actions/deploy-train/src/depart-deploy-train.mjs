import {
    closeTrain,
    createMergedBranch,
    getPullRequests,
    listEligiblePullRequests,
    enableAutoMergePullRequest,
    openPullRequest,
} from './github.mjs';

export default async function departDeployTrain ({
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
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function boardPullRequests({
    token,
    owner,
    repo,
    targetBranch,
    pullRequestTitle,
    pullRequests,
    log,
}) {
    if (pullRequests.length === 1) {
        const [pullRequest] = pullRequests;

        await enableAutoMergePullRequest({
            token,
            owner,
            repo,
            pullRequestNodeId: pullRequest.nodeId,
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

    const pullRequestBody = pullRequests
        .map((pullRequest) => `- #${pullRequest.number} ${pullRequest.title}`)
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
        owner,
        repo,
        pullRequestNodeId: openedPullRequest.pullRequestNodeId,
    });

    log(`PR opened: ${openedPullRequest.pullRequestUrl}`);

    return {
        branch,
        pullRequestUrl: openedPullRequest.pullRequestUrl,
    };
}