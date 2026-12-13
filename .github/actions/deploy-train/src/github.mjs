import * as github from '@actions/github';
import Commit from './commit.mjs';
import GitHubSearchQuery from './github-search-query.mjs';
import PullRequest from './pull-request.mjs';
import sleep from './sleep.mjs';

/**
 * GitHub API client bound to the current repository.
 */
export default class GitHub {
    /**
     * Authenticated Octokit client.
     *
     * @type {ReturnType<typeof github.getOctokit>}
     */
    #octokit;

    /**
     * Repository owner.
     *
     * @type {string}
     */
    #owner;

    /**
     * Repository name.
     *
     * @type {string}
     */
    #repo;

    /**
     * How many times to fetch an open PR whose mergeability is not computed yet before giving up.
     *
     * @type {number}
     */
    #mergeabilityMaxAttempts = 12;

    /**
     * Milliseconds before the second fetch of a PR whose mergeability is not computed yet, doubled before each next fetch.
     *
     * @type {number}
     */
    #mergeabilityInitialDelayMilliseconds = 1000;

    /**
     * Milliseconds that the delay between the fetches of a PR whose mergeability is not computed yet never exceeds.
     *
     * @type {number}
     */
    #mergeabilityMaxDelayMilliseconds = 15 * 1000;

    /**
     * How many times a call to GitHub is tried when it fails with an error worth another try.
     *
     * @type {number}
     */
    #retryMaxAttempts = 3;

    /**
     * Milliseconds before the second try of a call to GitHub, doubled before each next try.
     *
     * @type {number}
     */
    #retryInitialDelayMilliseconds = 1000;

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
     * Searches the open PRs of a base branch that match the criteria.
     * A criterion left out does not filter anything.
     *
     * @param {object} criteria
     * @param {string} criteria.baseBranch Base branch of the PRs.
     * @param {string | null} [criteria.label] Label the PRs must have.
     * @param {string | null} [criteria.excludedLabel] Label the PRs must not have.
     * @param {boolean | null} [criteria.reviewRequired] Whether the PRs wait for a required review.
     * @param {boolean | null} [criteria.changesRequested] Whether the PRs have requested changes.
     * @param {boolean | null} [criteria.queued] Whether the PRs are in the merge queue.
     * @returns {Promise<PullRequest[]>}
     */
    async searchPullRequests({
        baseBranch,
        label = null,
        excludedLabel = null,
        reviewRequired = null,
        changesRequested = null,
        queued = null,
    }) {
        const query = GitHubSearchQuery.ofOpenPullRequests({
            owner: this.#owner,
            repo: this.#repo,
            baseBranch,
        })
            .withLabel(label)
            .withoutLabel(excludedLabel)
            .withQualifier({ qualifier: 'review:required', enabled: reviewRequired })
            .withQualifier({ qualifier: 'review:changes_requested', enabled: changesRequested })
            .withQualifier({ qualifier: 'is:queued', enabled: queued });

        const items = await this.#searchPullRequests(query.toString());

        return this.findPullRequestsByNumbers(items.map(item => item.number));
    }

    /**
     * Lists the numbers of the closed PRs of a base branch that have a label, merged ones included.
     *
     * @param {object} criteria
     * @param {string} criteria.baseBranch Base branch of the PRs.
     * @param {string} criteria.label Label the PRs must have.
     * @returns {Promise<number[]>}
     */
    async listClosedPullRequestNumbers({
        baseBranch,
        label,
    }) {
        const query = GitHubSearchQuery.ofClosedPullRequests({
            owner: this.#owner,
            repo: this.#repo,
            baseBranch,
        }).withLabel(label);

        const items = await this.#searchPullRequests(query.toString());

        return items.map(item => item.number);
    }

    /**
     * Lists the open PRs of a base branch.
     *
     * @param {string} baseBranch Base branch of the PRs.
     * @returns {Promise<PullRequest[]>}
     */
    async listOpenPullRequests(baseBranch) {
        const { data } = await this.#octokit.rest.pulls.list({
            owner: this.#owner,
            repo: this.#repo,
            state: 'open',
            base: baseBranch,
            per_page: 100,
        });

        return this.findPullRequestsByNumbers(data.map(item => item.number));
    }

    /**
     * Tells whether a check that the PR requires has failed, timed out or errored on its head commit.
     *
     * @param {string} pullRequestNodeId GraphQL node ID of the PR.
     * @returns {Promise<boolean>}
     */
    async hasFailedRequiredCheck(pullRequestNodeId) {
        const graphqlQuery = `
            query(
                $pullRequestNodeId: ID!
            ) {
                node(id: $pullRequestNodeId) {
                    ... on PullRequest {
                        commits(last: 1) {
                            nodes {
                                commit {
                                    statusCheckRollup {
                                        contexts(first: 100) {
                                            nodes {
                                                ... on CheckRun {
                                                    conclusion
                                                    isRequired(pullRequestId: $pullRequestNodeId)
                                                }
                                                ... on StatusContext {
                                                    state
                                                    isRequired(pullRequestId: $pullRequestNodeId)
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        `;

        const { node } = await this.#octokit.graphql(graphqlQuery, {
            pullRequestNodeId,
        });

        const { statusCheckRollup } = node.commits.nodes[0].commit;

        if (statusCheckRollup === null) {
            return false;
        }

        return statusCheckRollup.contexts.nodes.some(context => {
            return context.isRequired && ['FAILURE', 'TIMED_OUT', 'ERROR'].includes(context.conclusion ?? context.state);
        });
    }

    /**
     * Tells whether a PR is in the merge queue.
     *
     * @param {string} pullRequestNodeId GraphQL node ID of the PR.
     * @returns {Promise<boolean>}
     */
    async isInMergeQueue(pullRequestNodeId) {
        const graphqlQuery = `
            query(
                $pullRequestNodeId: ID!
            ) {
                node(id: $pullRequestNodeId) {
                    ... on PullRequest {
                        isInMergeQueue
                    }
                }
            }
        `;

        const { node } = await this.#octokit.graphql(graphqlQuery, {
            pullRequestNodeId,
        });

        return node.isInMergeQueue;
    }

    /**
     * Gets the commit a branch points to.
     *
     * @param {string} branch Branch name.
     * @returns {Promise<string>} Commit SHA.
     */
    async getBranchSha(branch) {
        const { data: ref } = await this.#octokit.rest.git.getRef({
            owner: this.#owner,
            repo: this.#repo,
            ref: `heads/${branch}`,
        });

        return ref.object.sha;
    }

    /**
     * Creates a branch at a commit.
     *
     * @param {object} options
     * @param {string} options.branch Branch name.
     * @param {string} options.sha Commit SHA.
     * @returns {Promise<void>}
     */
    async createBranch({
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
     * Merges a commit into a branch, trying again when GitHub fails for a reason that can pass.
     * Merging the same commit again is safe, so a merge whose answer was lost is not applied twice.
     *
     * @param {object} options
     * @param {string} options.branch Branch receiving the merge.
     * @param {string} options.sha Commit to merge.
     * @param {string} options.message Message of the merge commit.
     * @returns {Promise<{ merged: boolean, conflicts: boolean, error: Error | null }>} Whether the commit merged, whether it conflicts with the branch, and the error when the merge failed for any other reason.
     * A conflict or a failure leaves the branch untouched.
     */
    async mergeCommitIntoBranch({
        branch,
        sha,
        message,
    }) {
        try {
            await this.#attempt(() => {
                return this.#octokit.rest.repos.merge({
                    owner: this.#owner,
                    repo: this.#repo,
                    base: branch,
                    head: sha,
                    commit_message: message,
                });
            });

            return {
                merged: true,
                conflicts: false,
                error: null,
            };
        } catch (error) {
            if (error.status === 409) {
                return {
                    merged: false,
                    conflicts: true,
                    error: null,
                };
            }

            return {
                merged: false,
                conflicts: false,
                error,
            };
        }
    }

    /**
     * Adds a label to a PR, creating the label when it does not exist.
     *
     * @param {object} options
     * @param {number} options.number Pull request number.
     * @param {string} options.label Label to add.
     * @returns {Promise<void>}
     */
    async addLabelToPullRequest({
        number,
        label,
    }) {
        await this.#octokit.rest.issues.addLabels({
            owner: this.#owner,
            repo: this.#repo,
            issue_number: number,
            labels: [label],
        });
    }

    /**
     * Removes a label from a PR, doing nothing when the PR does not have it.
     *
     * @param {object} options
     * @param {number} options.number Pull request number.
     * @param {string} options.label Label to remove.
     * @returns {Promise<void>}
     */
    async removeLabelFromPullRequest({
        number,
        label,
    }) {
        try {
            await this.#octokit.rest.issues.removeLabel({
                owner: this.#owner,
                repo: this.#repo,
                issue_number: number,
                name: label,
            });
        } catch (error) {
            if (error.status !== 404) {
                throw error;
            }
        }
    }

    /**
     * Deletes a branch.
     *
     * @param {string} branch Branch name.
     * @returns {Promise<void>}
     */
    async deleteBranch(branch) {
        await this.#octokit.rest.git.deleteRef({
            owner: this.#owner,
            repo: this.#repo,
            ref: `heads/${branch}`,
        });
    }

    /**
     * Opens a PR and returns it once GitHub has computed whether it conflicts.
     *
     * @param {object} options
     * @param {string} options.head Head branch.
     * @param {string} options.baseBranch Base branch of the PR.
     * @param {string} options.pullRequestTitle PR title.
     * @param {string} options.pullRequestBody PR body.
     * @returns {Promise<PullRequest>}
     */
    async openPullRequest({
        head,
        baseBranch,
        pullRequestTitle,
        pullRequestBody,
    }) {
        const number = await this.#createPullRequest({
            head,
            baseBranch,
            pullRequestTitle,
            pullRequestBody,
        });

        return this.findPullRequestByNumber(number);
    }

    /**
     * Fetches a PR as a PullRequest.
     * An open PR whose mergeability GitHub has not computed yet is fetched again until it is, or until the attempts end, waiting longer before each fetch up to a limit.
     *
     * @param {number} pullRequestNumber Pull request number.
     * @returns {Promise<PullRequest>}
     */
    async findPullRequestByNumber(pullRequestNumber) {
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
     * Fetches the PRs with the given numbers.
     *
     * @param {number[]} numbers Pull request numbers.
     * @returns {Promise<PullRequest[]>}
     */
    async findPullRequestsByNumbers(numbers) {
        const pullRequests = [];

        for (const number of numbers) {
            pullRequests.push(await this.findPullRequestByNumber(number));
        }

        return pullRequests;
    }

    /**
     * Lists the PRs merged into a branch, found from its merge commits.
     * Each merge commit has the PR head commit as second parent.
     *
     * @param {object} options
     * @param {string} options.baseBranch Branch the head branch started from.
     * @param {string} options.headBranch Branch with the merges.
     * @returns {Promise<PullRequest[]>} PRs in merge order.
     */
    async listMergedPullRequests({
        baseBranch,
        headBranch,
    }) {
        const commitTree = await this.#findCommitTreeBetween({
            baseBranch,
            headBranch,
        });

        if (!commitTree) {
            return [];
        }

        const pullRequests = [];

        for (const sha of commitTree.listMergedShas()) {
            const pullRequest = await this.#findPullRequestByHeadSha(sha);
            
            pullRequests.push(pullRequest);
        }

        return pullRequests;
    }

    /**
     * Comments on and closes the open PRs of a head branch.
     *
     * @param {object} options
     * @param {string} options.branch Head branch name.
     * @param {string} options.comment Comment left on each PR.
     * @returns {Promise<number[]>} Numbers of the PRs that were closed.
     */
    async closeOpenPullRequests({
        branch,
        comment,
    }) {
        const openPullRequests = await this.#listOpenPullRequestsByBranch(branch);

        for (const pullRequest of openPullRequests) {
            await this.commentOnPullRequest({
                number: pullRequest.number,
                comment,
            });

            await this.#closePullRequest(pullRequest.number);
        }

        return openPullRequests.map(pullRequest => pullRequest.number);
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
     * Fetches the raw PR, again while it is open and GitHub has not computed whether it can be merged.
     * The last attempt is returned as it is when the attempts end.
     *
     * @param {number} number Pull request number.
     * @returns {Promise<object>} Raw pull request.
     */
    async #fetchPullRequest(number) {
        for (let fetchNumber = 1; fetchNumber < this.#mergeabilityMaxAttempts; fetchNumber++) {
            const pullRequest = await this.#getPullRequest(number);

            if (pullRequest.state !== 'open' || pullRequest.mergeable !== null) {
                return pullRequest;
            }

            await this.#waitBeforeFetchingAgain(fetchNumber);
        }

        return this.#getPullRequest(number);
    }

    /**
     * Gets the raw PR once.
     *
     * @param {number} number Pull request number.
     * @returns {Promise<object>} Raw pull request.
     */
    async #getPullRequest(number) {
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
    async commentOnPullRequest({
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
     * Creates a PR.
     *
     * @param {object} options
     * @param {string} options.head Head branch.
     * @param {string} options.baseBranch Base branch of the PR.
     * @param {string} options.pullRequestTitle PR title.
     * @param {string} options.pullRequestBody PR body.
     * @returns {Promise<number>} Number of the PR.
     */
    async #createPullRequest({
        head,
        baseBranch,
        pullRequestTitle,
        pullRequestBody,
    }) {
        const { data: pullRequest } = await this.#octokit.rest.pulls.create({
            owner: this.#owner,
            repo: this.#repo,
            head,
            base: baseBranch,
            title: pullRequestTitle,
            body: pullRequestBody,
        });

        return pullRequest.number;
    }

    /**
     * Runs a call to GitHub and runs it again, waiting longer each time, while it fails with an error that can pass by itself.
     * That is no answer at all, a server error, too many requests or a rate limit.
     *
     * @template T
     * @param {() => Promise<T>} callback Call to GitHub.
     * @returns {Promise<T>} What the call returns.
     * @throws {Error} The error of the last try, or the first error that cannot pass.
     */
    async #attempt (callback) {
        for (let attemptNumber = 1; attemptNumber < this.#retryMaxAttempts; attemptNumber++) {
            try {
                return await callback();
            } catch (error) {
                const canPass = !error.status
                    || error.status >= 500
                    || error.status === 429
                    || (error.status === 403 && /rate limit/i.test(error.message));

                if (!canPass) {
                    throw error;
                }

                await sleep(this.#retryInitialDelayMilliseconds * 2 ** (attemptNumber - 1));
            }
        }

        return callback();
    }

    /**
     * Finds the commits between the base branch and the head branch, as a tree that starts at the newest commit.
     *
     * @param {object} options
     * @param {string} options.baseBranch Branch to compare against.
     * @param {string} options.headBranch Branch with the extra commits.
     * @returns {Promise<Commit | null>} Null when the head branch has no commits beyond the base branch.
     */
    async #findCommitTreeBetween({
        baseBranch,
        headBranch,
    }) {
        const plainCommits = await this.#octokit.paginate(
            this.#octokit.rest.repos.compareCommitsWithBasehead,
            {
                owner: this.#owner,
                repo: this.#repo,
                basehead: `${baseBranch}...${headBranch}`,
                per_page: 100,
            },
            response => response.data.commits.map(commit => ({
                sha: commit.sha,
                parentShas: commit.parents.map(parent => parent.sha),
            })),
        );

        return this.#buildCommitTree(plainCommits);
    }

    /**
     * Builds the commit tree of the branch and returns its newest commit.
     * The line follows the first parents and ends where the first parent is not one of the plain commits, which is the base branch.
     * Parents outside the line are commits without parents, so the commits inside the PRs are skipped.
     *
     * @param {{ sha: string, parentShas: string[] }[]} plainCommits Plain data of the commits, in any order.
     * @returns {Commit | null} The newest commit, or null when there are no commits.
     */
    #buildCommitTree(plainCommits) {
        const tipPlainCommit = this.#findTipPlainCommit(plainCommits);

        if (!tipPlainCommit) {
            return null;
        }

        return this.#buildCommit({
            plainCommit: tipPlainCommit,
            plainCommits,
        });
    }

    /**
     * Builds a commit with its parents.
     * The first parent is built the same way when it is one of the plain commits, and the other parents are commits without parents.
     *
     * @param {object} options
     * @param {{ sha: string, parentShas: string[] }} options.plainCommit Plain data of the commit.
     * @param {{ sha: string, parentShas: string[] }[]} options.plainCommits Plain data of every commit.
     * @returns {Commit}
     */
    #buildCommit({
        plainCommit,
        plainCommits,
    }) {
        const firstParentPlainCommit = plainCommits.find(candidate => candidate.sha === plainCommit.parentShas[0]);

        const parents = plainCommit.parentShas.map((sha, index) => {
            if (index === 0 && firstParentPlainCommit) {
                return this.#buildCommit({
                    plainCommit: firstParentPlainCommit,
                    plainCommits,
                });
            }

            return new Commit({ sha });
        });

        return new Commit({
            sha: plainCommit.sha,
            parents,
        });
    }

    /**
     * Finds the newest plain commit, the only one that is not a parent of another.
     *
     * @param {{ sha: string, parentShas: string[] }[]} plainCommits Plain data of the commits.
     * @returns {{ sha: string, parentShas: string[] } | null} Null when there are no plain commits.
     */
    #findTipPlainCommit(plainCommits) {
        const parentShas = new Set();

        for (const plainCommit of plainCommits) {
            for (const parentSha of plainCommit.parentShas) {
                parentShas.add(parentSha);
            }
        }

        return plainCommits.find(plainCommit => !parentShas.has(plainCommit.sha)) ?? null;
    }

    /**
     * Finds the PR whose head is the given commit.
     *
     * @param {string} sha Commit SHA.
     * @returns {Promise<PullRequest>}
     * @throws {Error} When no PR has the commit as head.
     */
    async #findPullRequestByHeadSha(sha) {
        const { data } = await this.#octokit.rest.repos.listPullRequestsAssociatedWithCommit({
            owner: this.#owner,
            repo: this.#repo,
            commit_sha: sha,
        });

        const associatedPullRequest = data.find(item => item.head.sha === sha);

        if (!associatedPullRequest) {
            throw new Error(`No pull request has ${sha} as head`);
        }

        return this.findPullRequestByNumber(associatedPullRequest.number);
    }

    /**
     * Lists the open PRs whose head is the given branch.
     *
     * @param {string} branch Head branch name.
     * @returns {Promise<object[]>} Raw PR data.
     */
    async #listOpenPullRequestsByBranch(branch) {
        const { data } = await this.#octokit.rest.pulls.list({
            owner: this.#owner,
            repo: this.#repo,
            state: 'open',
            head: `${this.#owner}:${branch}`,
        });

        return data;
    }

    /**
     * Waits before fetching again a PR whose mergeability is not computed yet.
     * The wait starts at the initial delay, doubles after each fetch and never exceeds the maximum delay.
     *
     * @param {number} fetchNumber Ordinal of the fetch just made, starting at one.
     * @returns {Promise<void>}
     */
    async #waitBeforeFetchingAgain (fetchNumber) {
        const sleepInMs = Math.min(
            this.#mergeabilityInitialDelayMilliseconds * 2 ** (fetchNumber - 1),
            this.#mergeabilityMaxDelayMilliseconds,
        );

        await sleep(sleepInMs);
    }
}
