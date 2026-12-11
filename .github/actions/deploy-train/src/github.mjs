import * as github from '@actions/github';
import {
    enableAutoMergeMutation,
    enqueuePullRequestMutation,
    mergeStateStatusQuery,
    searchPullRequestsQuery,
} from './graphql.mjs';

export async function listOpenPullRequests({
    token,
    label,
    targetBranch,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);

    const search = [
        `repo:${owner}/${repo}`,
        'is:pr',
        'is:open',
        `base:${targetBranch}`,
        '-review:required',
        '-review:changes_requested',
        '-is:queued',
        `label:"${label}"`,
    ].join(' ');

    const { search: page } = await octokit.graphql(
        searchPullRequestsQuery,
        {
            search,
        },
    );

    const numbersOnTrains = await listNumbersOnOpenTrains({
        octokit,
    });

    const candidates = page.nodes
        .map(toPullRequest)
        .filter((pullRequest) => !pullRequest.hasAutoMerge)
        .filter((pullRequest) => !numbersOnTrains.includes(pullRequest.number));

    const pullRequests = [];

    for (const pullRequest of candidates) {
        const status = await getMergeStateStatus({
            octokit,
            pullRequestId: pullRequest.id,
        });

        if (isMergeable(status)) {
            pullRequests.push(pullRequest);
        }
    }

    return pullRequests;
}

export async function createMergedBranch({
    token,
    base,
    pullRequests,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const numbers = pullRequests
        .map((pullRequest) => pullRequest.number)
        .sort((first, second) => first - second);
    const name = `${trainBranchPrefix}${numbers.join('-')}`;
    const octokit = github.getOctokit(token);

    const { data: baseRef } = await octokit.rest.git.getRef({
        owner,
        repo,
        ref: `heads/${base}`,
    });

    await octokit.rest.git.createRef({
        owner,
        repo,
        ref: `refs/heads/${name}`,
        sha: baseRef.object.sha,
    });

    try {
        for (const pullRequest of pullRequests) {
            await octokit.rest.repos.merge({
                owner,
                repo,
                base: name,
                head: pullRequest.sha,
                commit_message: `Merge #${pullRequest.number} ${pullRequest.title}`,
            });
        }
    } catch (error) {
        await octokit.rest.git.deleteRef({
            owner,
            repo,
            ref: `heads/${name}`,
        });

        throw error;
    }

    return name;
}

export async function mergePullRequest({
    token,
    pullRequestId,
    number,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);
    const status = await getMergeStateStatus({
        octokit,
        pullRequestId,
    });

    if (isMergeable(status)) {
        const hasQueue = await hasMergeQueue({
            octokit,
            number,
        });

        if (hasQueue) {
            await enqueuePullRequest({
                octokit,
                pullRequestId,
            });

            return 'enqueued';
        }

        await octokit.rest.pulls.merge({
            owner,
            repo,
            pull_number: number,
            merge_method: 'merge',
        });

        return 'merged';
    }

    await enableAutoMerge({
        octokit,
        pullRequestId,
    });

    return 'auto-merge';
}

export async function openPullRequest({
    token,
    head,
    base,
    pullRequests,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);
    const body = pullRequests
        .map((pullRequest) => `- #${pullRequest.number} ${pullRequest.title}`)
        .join('\n');

    const { data: pullRequest } = await octokit.rest.pulls.create({
        owner,
        repo,
        head,
        base,
        title: `Deploy train ${head}`,
        body,
    });

    await mergePullRequest({
        token,
        pullRequestId: pullRequest.node_id,
        number: pullRequest.number,
    });

    return pullRequest.html_url;
}

export function getTrainNumbers(branch) {
    return branch
        .slice(trainBranchPrefix.length)
        .split('-')
        .map(Number);
}

export async function getPullRequests({
    token,
    numbers,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);
    const pullRequests = [];

    for (const number of numbers) {
        const { data } = await octokit.rest.pulls.get({
            owner,
            repo,
            pull_number: number,
        });

        pullRequests.push({
            id: data.node_id,
            number: data.number,
            title: data.title,
            url: data.html_url,
            branch: data.head.ref,
            sha: data.head.sha,
            hasAutoMerge: data.auto_merge !== null,
            isOpen: data.state === 'open',
        });
    }

    return pullRequests.filter((pullRequest) => pullRequest.isOpen);
}

export async function closeTrain({
    token,
    branch,
    comment,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);

    const { data: openPullRequests } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: 'open',
        head: `${owner}:${branch}`,
    });

    if (openPullRequests.length === 0) {
        return false;
    }

    for (const pullRequest of openPullRequests) {
        await octokit.rest.issues.createComment({
            owner,
            repo,
            issue_number: pullRequest.number,
            body: comment,
        });

        await octokit.rest.pulls.update({
            owner,
            repo,
            pull_number: pullRequest.number,
            state: 'closed',
        });
    }

    await octokit.rest.git.deleteRef({
        owner,
        repo,
        ref: `heads/${branch}`,
    });

    return true;
}

function isMergeable(status) {
    return status === 'CLEAN' || status === 'UNSTABLE';
}

function toPullRequest(node) {
    return {
        id: node.id,
        number: node.number,
        title: node.title,
        url: node.url,
        branch: node.headRefName,
        sha: node.headRefOid,
        hasAutoMerge: node.autoMergeRequest !== null,
    };
}

const mergeStateStatusAttempts = 5;
const mergeStateStatusIntervalMilliseconds = 2 * 1000;

function sleep(milliseconds) {
    return new Promise((resolve) => setTimeout(resolve, milliseconds));
}

async function getMergeStateStatus({
    octokit,
    pullRequestId,
    attemptsLeft = mergeStateStatusAttempts,
}) {
    const { node } = await octokit.graphql(
        mergeStateStatusQuery,
        {
            pullRequestId,
        },
    );

    if (node.mergeStateStatus !== 'UNKNOWN' || attemptsLeft <= 1) {
        return node.mergeStateStatus;
    }

    await sleep(mergeStateStatusIntervalMilliseconds);

    return getMergeStateStatus({
        octokit,
        pullRequestId,
        attemptsLeft: attemptsLeft - 1,
    });
}

async function enableAutoMerge({
    octokit,
    pullRequestId,
}) {
    await octokit.graphql(
        enableAutoMergeMutation,
        {
            pullRequestId,
        },
    );
}

async function hasMergeQueue({
    octokit,
    number,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;

    const { data: pullRequest } = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: number,
    });

    const { data: rules } = await octokit.rest.repos.getBranchRules({
        owner,
        repo,
        branch: pullRequest.base.ref,
    });

    return rules.some((rule) => rule.type === 'merge_queue');
}

async function enqueuePullRequest({
    octokit,
    pullRequestId,
}) {
    await octokit.graphql(
        enqueuePullRequestMutation,
        {
            pullRequestId,
        },
    );
}

const trainBranchPrefix = 'deploy-train/prs-';

async function listNumbersOnOpenTrains({
    octokit,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;

    const { data: openPullRequests } = await octokit.rest.pulls.list({
        owner,
        repo,
        state: 'open',
        per_page: 100,
    });

    return openPullRequests
        .map((pullRequest) => pullRequest.head.ref)
        .filter((branch) => branch.startsWith(trainBranchPrefix))
        .flatMap((branch) => getTrainNumbers(branch));
}
