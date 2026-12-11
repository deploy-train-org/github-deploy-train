import * as github from '@actions/github';
import { enableAutoMergeMutation } from './graphql.mjs';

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

    return fromPullRequest(pullRequest);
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

export async function openPullRequest({
    token,
    head,
    base,
    pullRequestTitle,
    pullRequestBody,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const octokit = github.getOctokit(token);

    const { data: pullRequest } = await octokit.rest.pulls.create({
        owner,
        repo,
        head,
        base,
        title: pullRequestTitle,
        body: pullRequestBody,
    });

    return fromPullRequest(pullRequest);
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

export async function enableAutoMergePullRequest({
    token,
    owner,
    repo,
    pullRequestNodeId,
}) {
    const octokit = github.getOctokit(token);

    await octokit.graphql(
        enableAutoMergeMutation,
        {
            owner,
            repo,
            pullRequestNodeId,
        },
    );
}

function fromPullRequest(pullRequest) {
    return {
        nodeId: pullRequest.node_id,
        number: pullRequest.number,
        title: pullRequest.title,
        url: pullRequest.html_url,
        sha: pullRequest.head.sha,
        branch: pullRequest.head.ref,
        mergeable: pullRequest.mergeable,
        hasAutoMerge: pullRequest.auto_merge !== null,
    };
}