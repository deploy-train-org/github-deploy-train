import * as github from '@actions/github';
import Commit from './commit.mjs';
import DeployTrainBranch from './deploy-train-branch.mjs';
import DeployTrainCommits from './deploy-train-commits.mjs';
import PullRequest from './pull-request.mjs';

/**
 * GitHub API client bound to the current repository.
 */
export default class GitHub {
    /**
     * Authenticated Octokit client.
     * @type {ReturnType<typeof github.getOctokit>}
     */
    #octokit;
    /**
     * Repository owner.
     * @type {string}
     */
    #owner;
    /**
     * Repository name.
     * @type {string}
     */
    #repo;

    /**
     * Creates the client and reads the current repository.
     *
     * @param {string} token Token with access to the repository.
     */
    constructor(token) {
        const { owner, repo } = github.context.repo;

        this.#octokit = github.getOctokit(token);
        this.#owner = owner;
        this.#repo = repo;
    }

    /**
     * Lists mergeable PRs with the label, up to the maximum.
     *
     * @param {object} options
     * @param {string} options.label Label that marks a PR as ready.
     * @param {string} options.targetBranch Target branch of the PRs.
     * @param {number} options.maxPullRequests Maximum number of PRs returned.
     * @returns {Promise<PullRequest[]>}
     */
    async listEligiblePullRequests({
        label,
        targetBranch,
        maxPullRequests,
    }) {
        const search = [
            `repo:${this.#owner}/${this.#repo}`,
            'is:pr',
            'is:open',
            `base:${targetBranch}`,
            '-review:required',
            '-review:changes_requested',
            '-is:queued',
            `label:"${label}"`,
        ].join(' ');

        const items = await this.#searchPullRequests(search);

        const pullRequests = await this.findPullRequestsByNumbers(items.map(item => item.number));

        return pullRequests
            .filter(pullRequest => pullRequest.getMergeable())
            .slice(0, maxPullRequests);
    }

    /**
     * Searches PRs with a GitHub search query.
     *
     * @param {string} search Search query.
     * @returns {Promise<object[]>} Raw search results.
     */
    async #searchPullRequests(search) {
        const { data } = await this.#octokit.rest.search.issuesAndPullRequests({
            q: search,
            per_page: 100,
        });

        return data.items;
    }

    /**
     * Fetches a PR as a PullRequest.
     *
     * @param {number} pullRequestNumber Pull request number.
     * @returns {Promise<PullRequest>}
     */
    async #findPullRequestByNumber(pullRequestNumber) {
        const pullRequest = await this.#fetchPullRequest(pullRequestNumber);

        return new PullRequest({
            nodeId: pullRequest.node_id,
            number: pullRequest.number,
            title: pullRequest.title,
            url: pullRequest.html_url,
            sha: pullRequest.head.sha,
            branch: pullRequest.head.ref,
            mergeable: pullRequest.mergeable,
            hasAutoMerge: pullRequest.auto_merge !== null,
        });
    }

    /**
     * Creates the train branch and merges every PR into it.
     * Deletes the branch when a merge fails.
     *
     * @param {object} options
     * @param {string} options.targetBranch Target branch of the PRs.
     * @param {PullRequest[]} options.pullRequests PRs to merge.
     * @returns {Promise<string>} Name of the created branch.
     * @throws {Error} The merge error, after the branch is deleted.
     */
    async createMergedBranch({
        targetBranch,
        pullRequests,
    }) {
        const { data: baseRef } = await this.#octokit.rest.git.getRef({
            owner: this.#owner,
            repo: this.#repo,
            ref: `heads/${targetBranch}`,
        });

        const pullRequestNumbers = pullRequests.map(pullRequest => pullRequest.getNumber());

        const deployTrainBranch = new DeployTrainBranch({
            targetBranch,
            pullRequestNumbers,
        });

        const name = deployTrainBranch.getName();

        await this.#createBranch({
            branch: name,
            sha: baseRef.object.sha,
        });

        try {
            await this.#mergePullRequests({
                branch: name,
                pullRequests,
            });
        } catch (error) {
            await this.#deleteBranch(name);

            throw error;
        }

        return name;
    }

    /**
     * Fetches the raw PR data.
     *
     * @param {number} number Pull request number.
     * @returns {Promise<object>}
     */
    async #fetchPullRequest(number) {
        const { data } = await this.#octokit.rest.pulls.get({
            owner: this.#owner,
            repo: this.#repo,
            pull_number: number,
        });

        return data;
    }

    /**
     * Comments on a PR.
     *
     * @param {object} options
     * @param {number} options.number Pull request number.
     * @param {string} options.comment Comment body.
     * @returns {Promise<void>}
     */
    async #commentOnPullRequest({
        number,
        comment,
    }) {
        await this.#octokit.rest.issues.createComment({
            owner: this.#owner,
            repo: this.#repo,
            issue_number: number,
            body: comment,
        });
    }

    /**
     * Closes a PR.
     *
     * @param {number} number Pull request number.
     * @returns {Promise<void>}
     */
    async #closePullRequest(number) {
        await this.#octokit.rest.pulls.update({
            owner: this.#owner,
            repo: this.#repo,
            pull_number: number,
            state: 'closed',
        });
    }

    /**
     * Creates a branch at a commit.
     *
     * @param {object} options
     * @param {string} options.branch Branch name.
     * @param {string} options.sha Commit SHA.
     * @returns {Promise<void>}
     */
    async #createBranch({
        branch,
        sha,
    }) {
        await this.#octokit.rest.git.createRef({
            owner: this.#owner,
            repo: this.#repo,
            ref: `refs/heads/${branch}`,
            sha,
        });
    }

    /**
     * Deletes a branch.
     *
     * @param {string} branch Branch name.
     * @returns {Promise<void>}
     */
    async #deleteBranch(branch) {
        await this.#octokit.rest.git.deleteRef({
            owner: this.#owner,
            repo: this.#repo,
            ref: `heads/${branch}`,
        });
    }

    /**
     * Merges each PR into a branch.
     *
     * @param {object} options
     * @param {string} options.branch Branch receiving the merges.
     * @param {PullRequest[]} options.pullRequests PRs to merge.
     * @returns {Promise<void>}
     */
    async #mergePullRequests({
        branch,
        pullRequests,
    }) {
        for (const pullRequest of pullRequests) {
            await this.#mergePullRequest({
                branch,
                pullRequest,
            });
        }
    }

    /**
     * Merges one PR into a branch.
     *
     * @param {object} options
     * @param {string} options.branch Branch receiving the merge.
     * @param {PullRequest} options.pullRequest PR to merge.
     * @returns {Promise<void>}
     */
    async #mergePullRequest({
        branch,
        pullRequest,
    }) {
        await this.#octokit.rest.repos.merge({
            owner: this.#owner,
            repo: this.#repo,
            base: branch,
            head: pullRequest.getSha(),
            commit_message: `Merge #${pullRequest.getNumber()} ${pullRequest.getTitle()}`,
        });
    }

    /**
     * Opens a PR and returns it.
     *
     * @param {object} options
     * @param {string} options.head Head branch.
     * @param {string} options.targetBranch Target branch of the PR.
     * @param {string} options.pullRequestTitle PR title.
     * @param {string} options.pullRequestBody PR body.
     * @returns {Promise<PullRequest>}
     */
    async openPullRequest({
        head,
        targetBranch,
        pullRequestTitle,
        pullRequestBody,
    }) {
        const { data: pullRequest } = await this.#octokit.rest.pulls.create({
            owner: this.#owner,
            repo: this.#repo,
            head,
            base: targetBranch,
            title: pullRequestTitle,
            body: pullRequestBody,
        });

        return new PullRequest({
            nodeId: pullRequest.node_id,
            number: pullRequest.number,
            title: pullRequest.title,
            url: pullRequest.html_url,
            sha: pullRequest.head.sha,
            branch: pullRequest.head.ref,
            mergeable: pullRequest.mergeable,
            hasAutoMerge: pullRequest.auto_merge !== null,
        });
    }

    /**
     * Fetches the PRs with the given numbers.
     *
     * @param {number[]} numbers Pull request numbers.
     * @returns {Promise<PullRequest[]>}
     */
    async findPullRequestsByNumbers(numbers) {
        const pullRequests = [];

        for (const number of numbers) {
            pullRequests.push(await this.#findPullRequestByNumber(number));
        }

        return pullRequests;
    }

    /**
     * Lists the PRs merged into a train branch, found from its merge commits.
     * Each merge commit has the PR head commit as second parent.
     *
     * @param {object} options
     * @param {string} options.targetBranch Target branch the train started from.
     * @param {string} options.branch Train branch.
     * @returns {Promise<PullRequest[]>} PRs in merge order.
     */
    async listMergedPullRequests({
        targetBranch,
        branch,
    }) {
        const commits = await this.#listCommits({ targetBranch, branch });

        const deployTrainCommits = new DeployTrainCommits(commits);

        const headShas = deployTrainCommits.getPullRequestHeadShas();

        const pullRequests = [];

        for (const sha of headShas) {
            const pullRequest = await this.#findPullRequestByHeadSha(sha);

            pullRequests.push(await this.#findPullRequestByNumber(pullRequest.number));
        }

        return pullRequests;
    }

    /**
     * Lists the commits a branch has beyond the target branch.
     *
     * @param {object} options
     * @param {string} options.targetBranch Target branch to compare against.
     * @param {string} options.branch Branch with the extra commits.
     * @returns {Promise<Commit[]>}
     */
    async #listCommits({
        targetBranch,
        branch,
    }) {
        return this.#octokit.paginate(
            this.#octokit.rest.repos.compareCommitsWithBasehead,
            {
                owner: this.#owner,
                repo: this.#repo,
                basehead: `${targetBranch}...${branch}`,
                per_page: 100,
            },
            response => response.data.commits.map(commit => new Commit({
                sha: commit.sha,
                parentShas: commit.parents.map(parent => parent.sha),
            })),
        );
    }

    /**
     * Finds the PR whose head is the given commit.
     *
     * @param {string} sha Commit SHA.
     * @returns {Promise<object>} Raw PR data.
     * @throws {Error} When no PR has the commit as head.
     */
    async #findPullRequestByHeadSha(sha) {
        const { data } = await this.#octokit.rest.repos.listPullRequestsAssociatedWithCommit({
            owner: this.#owner,
            repo: this.#repo,
            commit_sha: sha,
        });

        const pullRequest = data.find(item => item.head.sha === sha);

        if (!pullRequest) {
            throw new Error(`No pull request has ${sha} as head`);
        }

        return pullRequest;
    }

    /**
     * Comments on and closes the open PRs of a branch, then deletes it.
     *
     * @param {object} options
     * @param {string} options.branch Train branch name.
     * @param {string} options.comment Comment left on each PR.
     * @returns {Promise<string | null>} Title of the first closed PR, or null when none is open.
     */
    async closeTrain({
        branch,
        comment,
    }) {
        const { data: openPullRequests } = await this.#octokit.rest.pulls.list({
            owner: this.#owner,
            repo: this.#repo,
            state: 'open',
            head: `${this.#owner}:${branch}`,
        });

        if (openPullRequests.length === 0) {
            return null;
        }

        for (const pullRequest of openPullRequests) {
            await this.#commentOnPullRequest({
                number: pullRequest.number,
                comment,
            });

            await this.#closePullRequest(pullRequest.number);
        }

        await this.#deleteBranch(branch);

        return openPullRequests[0].title;
    }

    /**
     * Enables auto merge on a PR.
     *
     * @param {string} pullRequestNodeId GraphQL node ID of the PR.
     * @returns {Promise<void>}
     */
    async enableAutoMergePullRequest(pullRequestNodeId) {
        const graphqlQuery = `
            mutation(
                $pullRequestNodeId: ID!
            ) {
                enablePullRequestAutoMerge(
                    input: {
                        pullRequestId: $pullRequestNodeId
                        mergeMethod: MERGE
                    }
                ) {
                    clientMutationId
                }
            }
        `;
        
        await this.#octokit.graphql(graphqlQuery, {
            owner: this.#owner,
            repo: this.#repo,
            pullRequestNodeId,
        });
    }
}
