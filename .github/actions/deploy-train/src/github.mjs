import * as github from '@actions/github';
import {
    enableAutoMergeMutation,
    mergeStateStatusQuery,
    searchPullRequestsQuery,
} from './graphql.mjs';

export async function listEligiblePullRequests ({
    token,
    label,
    targetBranch,
    maxPullRequests,
}) {
    const { owner, repo } = github.context.repo;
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

    const { data } = await octokit.rest.search.issuesAndPullRequests({
        q: search,
        per_page: 100,
    });

    const pullRequestNumbers = data.items.map(item => item.number);

    const pullRequests = await findPullRequestByNumbers({
        token,
        owner,
        repo,
        pullRequestNumbers,
    });

    return pullRequests
        .filter(pullRequest => pullRequest.mergeable)
        .slice(0, maxPullRequests);
}

async function findPullRequestByNumbers ({
    token,
    owner,
    repo,
    pullRequestNumbers,
}) {
    const pullRequests = [];

    for (const pullRequestNumber of pullRequestNumbers) {
        const pullRequest = await findPullRequestByNumber({
            token,
            owner,
            repo,
            pullRequestNumber,
        });

        pullRequests.push(pullRequest);
    }

    return pullRequests;
}

async function findPullRequestByNumber ({
    token,
    owner,
    repo,
    pullRequestNumber,
}) {
    const octokit = github.getOctokit(token);

    const { data: pullRequest } = await octokit.rest.pulls.get({
        owner,
        repo,
        pull_number: pullRequestNumber,
    });

    return pullRequest;
}

function createMergedBranchName(base, pullRequests) {
    const numbers = pullRequests
        .map((pullRequest) => pullRequest.number)
        .sort((first, second) => first - second);

    return `deploy-train-to-${base}/prs-${numbers.join('-')}`;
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
    
    const octokit = github.getOctokit(token);
    
    const { data: baseRef } = await octokit.rest.git.getRef({
        owner,
        repo,
        ref: `heads/${base}`,
    });

    const name = createMergedBranchName(base, pullRequests);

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
            await enableAutoMerge({
                octokit,
                pullRequestId,
            });

            return;
        }

        await octokit.rest.pulls.merge({
            owner,
            repo,
            pull_number: number,
            merge_method: 'merge',
        });

        return;
    }

    await enableAutoMerge({
        octokit,
        pullRequestId,
    });
}

export async function openPullRequest({
    token,
    head,
    base,
    pullRequestTitle,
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
        title: pullRequestTitle,
        body,
    });

    await mergePullRequest({
        token,
        pullRequestId: pullRequest.node_id,
        number: pullRequest.number,
    });

    return pullRequest.html_url;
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
        return null;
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

    return openPullRequests[0].title;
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
