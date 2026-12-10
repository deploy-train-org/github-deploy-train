import * as github from '@actions/github';

const query = `
    query(
        $search: String!
    ) {
        search(
            query: $search
            type: ISSUE
            first: 100
        ) {
            nodes {
                ... on PullRequest {
                    number
                    title
                    url
                    headRefName
                    headRefOid
                }
            }
        }
    }
`;

function toPullRequest(node) {
    return {
        number: node.number,
        title: node.title,
        url: node.url,
        branch: node.headRefName,
        sha: node.headRefOid,
    };
}

export async function listOpenPullRequests({
    token,
    label,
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
        '-review:required',
        '-review:changes_requested',
        '-is:queued',
        `label:"${label}"`,
    ].join(' ');

    const { search: page } = await octokit.graphql(
        query,
        {
            search,
        },
    );

    return page.nodes.map(toPullRequest);
}

export async function createMergedBranch({
    token,
    pullRequests,
}) {
    const {
        owner,
        repo,
    } = github.context.repo;
    const {
        runId,
        payload,
    } = github.context;
    const base = payload.repository.default_branch;
    const name = `deploy-train/${runId}-${process.env.GITHUB_RUN_ATTEMPT}`;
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

    for (const pullRequest of pullRequests) {
        await octokit.rest.repos.merge({
            owner,
            repo,
            base: name,
            head: pullRequest.sha,
            commit_message: `Merge #${pullRequest.number} ${pullRequest.title}`,
        });
    }

    return name;
}

const enableAutoMergeMutation = `
    mutation(
        $pullRequestId: ID!
        $mergeMethod: PullRequestMergeMethod!
    ) {
        enablePullRequestAutoMerge(
            input: {
                pullRequestId: $pullRequestId
                mergeMethod: $mergeMethod
            }
        ) {
            clientMutationId
        }
    }
`;

export async function openPullRequest({
    token,
    head,
    base,
    mergeMethod,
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

    await octokit.graphql(
        enableAutoMergeMutation,
        {
            pullRequestId: pullRequest.node_id,
            mergeMethod,
        },
    );

    return pullRequest.html_url;
}
