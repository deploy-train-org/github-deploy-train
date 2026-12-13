/**
 * Boards PRs on a deploy train, enabling auto merge on them.
 */
export default class BoardDeployTrain {
    /**
     * Start of the name of every train branch, followed by the base branch.
     *
     * @type {string}
     */
    static #branchPrefix = 'deploy-train-to-';

    /**
     * Label of the PRs that are ready to board a train.
     *
     * @type {string}
     */
    static readyLabel = 'Ready To Deploy Train';

    /**
     * Label of the PRs that are on a train, so that depart does not board them again.
     *
     * @type {string}
     */
    static boardedLabel = 'On Deploy Train';

    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Base branch of the PRs.
     *
     * @type {string}
     */
    #baseBranch;

    /**
     * Title of the train PR.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Line that opens the body of the train PR, or null for none.
     *
     * @type {string | null}
     */
    #pullRequestHeader;

    /**
     * Fewest PRs that make a train, since a PR alone needs none.
     *
     * @type {number}
     */
    #minimumPullRequests = 2;

    /**
     * Number of times a train that conflicts right after it opens is built again before giving up.
     *
     * @type {number}
     */
    #maxAttempts = 3;

    /**
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.baseBranch Base branch of the PRs.
     * @param {string} options.pullRequestTitle Title of the train PR.
     * @param {string | null} options.pullRequestHeader Line that opens the body of the train PR, or null for none.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the base branch or the title is blank.
     */
    constructor({
        github,
        baseBranch,
        pullRequestTitle,
        pullRequestHeader,
        log,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        if (!pullRequestTitle) {
            throw new TypeError('Pull request title cannot be blank');
        }

        this.#github = github;
        this.#baseBranch = baseBranch;
        this.#pullRequestTitle = pullRequestTitle;
        this.#pullRequestHeader = pullRequestHeader;
        this.#log = log;
    }

    /**
     * Enables auto merge directly on a single PR or opens a train PR for several.
     * The train branch is built first, so a lone PR is boarded only after the branch is deleted.
     * A PR that conflicts with the others is skipped, and the rest board without it.
     * A train that conflicts with the base branch right after it opens is built again, up to a limit.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {Promise<{ branch?: string, pullRequestUrl?: string, failedPullRequests: PullRequest[] }>} The train or the lone PR that boarded, if any, and the PRs that could not be merged.
     */
    async board(pullRequests) {
        for (let attemptNumber = 1; attemptNumber <= this.#maxAttempts; attemptNumber++) {
            const {
                branch,
                mergedPullRequests,
                failedPullRequests,
            } = await this.#createTrainBranch(pullRequests);

            if (mergedPullRequests.length < this.#minimumPullRequests) {
                if (mergedPullRequests.length === 0) {
                    this.#log('No PR left to board');

                    return { failedPullRequests };
                }

                const boardedAlone = await this.#boardAlone(mergedPullRequests[0]);

                return {
                    ...boardedAlone,
                    failedPullRequests,
                };
            }

            this.#log(`Branch ${branch} created with ${mergedPullRequests.length} PRs`);

            const openedPullRequest = await this.#openTrainPullRequest({
                branch,
                pullRequests: mergedPullRequests,
            });

            if (openedPullRequest.hasConflict()) {
                await this.#recallConflictingTrain(branch);

                continue;
            }

            await this.#github.enableAutoMergePullRequest(openedPullRequest.getNodeId());

            await this.#labelBoardedPullRequests(mergedPullRequests);

            this.#log(`PR opened: ${openedPullRequest.getUrl()}`);

            return {
                branch,
                pullRequestUrl: openedPullRequest.getUrl(),
                failedPullRequests,
            };
        }

        this.#log(`Giving up, the train conflicted with ${this.#baseBranch} ${this.#maxAttempts} times`);

        return {
            failedPullRequests: [],
        };
    }

    /**
     * Tells whether a branch name is the name of a train branch of a base branch.
     *
     * @param {object} options
     * @param {string} options.branch Branch name.
     * @param {string} options.baseBranch Base branch of the train.
     * @returns {boolean}
     */
    static isTrainBranch({
        branch,
        baseBranch,
    }) {
        return branch.startsWith(`${BoardDeployTrain.#branchPrefix}${baseBranch}/`);
    }

    /**
     * Marks the PRs as not on a train, so that they can board again.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {PullRequest[]} options.pullRequests PRs to unmark.
     * @returns {Promise<void>}
     */
    static async unboard({
        github,
        pullRequests,
    }) {
        for (const pullRequest of pullRequests) {
            await github.removeLabelFromPullRequest({
                number: pullRequest.getNumber(),
                label: BoardDeployTrain.boardedLabel,
            });
        }
    }

    /**
     * Enables auto merge directly on a PR that has no other PR to share a train with.
     *
     * @param {PullRequest} pullRequest PR to board.
     * @returns {Promise<{ pullRequestUrl: string }>}
     */
    async #boardAlone(pullRequest) {
        await this.#github.enableAutoMergePullRequest(pullRequest.getNodeId());

        this.#log(`No train needed for #${pullRequest.getNumber()}`);

        return {
            pullRequestUrl: pullRequest.getUrl(),
        };
    }

    /**
     * Closes the PR of a train that conflicts with the base branch right after it opened and deletes its branch.
     * The base branch moved while the train was being built, so the PRs board again on a new train.
     *
     * @param {string} branch Branch of the train.
     * @returns {Promise<void>}
     */
    async #recallConflictingTrain(branch) {
        await this.#github.closeOpenPullRequests({
            branch,
            comment: 'This deploy train conflicts with the base branch, so it was recalled.',
        });

        await this.#github.deleteBranch(branch);

        this.#log(`Recalled ${branch} right after opening, it conflicts with ${this.#baseBranch}`);
    }

    /**
     * Marks the PRs on the train, so that depart does not board them again.
     *
     * @param {PullRequest[]} pullRequests PRs on the train.
     * @returns {Promise<void>}
     */
    async #labelBoardedPullRequests(pullRequests) {
        for (const pullRequest of pullRequests) {
            await this.#github.addLabelToPullRequest({
                number: pullRequest.getNumber(),
                label: BoardDeployTrain.boardedLabel,
            });
        }
    }

    /**
     * Names a train branch after the base branch and the current time, which makes the name unique among the trains of a base branch.
     *
     * @returns {string}
     */
    #createBranchName() {
        const timestamp = new Date().toISOString().replace(/[:.]/g, '-');

        return `${BoardDeployTrain.#branchPrefix}${this.#baseBranch}/${timestamp}`;
    }

    /**
     * Creates a new train branch at the commit the base branch points to now.
     *
     * @returns {Promise<string>} Name of the branch.
     */
    async #createBranchFromBase() {
        const branch = this.#createBranchName();

        const baseSha = await this.#github.getBranchSha(this.#baseBranch);

        await this.#github.createBranch({
            branch,
            sha: baseSha,
        });

        return branch;
    }

    /**
     * Creates the branch of the train with every PR merged into it.
     *
     * @param {PullRequest[]} pullRequests PRs to merge.
     * @returns {Promise<{ branch: string, mergedPullRequests: PullRequest[], failedPullRequests: PullRequest[] }>} The branch name, the PRs that merged into it and the PRs that could not be merged.
     * The PRs that conflict or could not be merged are logged and left out.
     * The branch is deleted when fewer PRs than the minimum merged, since there is no train to carry them.
     */
    async #createTrainBranch(pullRequests) {
        const branch = await this.#createBranchFromBase();

        const mergedPullRequests = [];
        const failedPullRequests = [];

        for (const pullRequest of pullRequests) {
            const mergeResult = await this.#github.mergeCommitIntoBranch({
                branch,
                sha: pullRequest.getSha(),
                message: `Merge #${pullRequest.getNumber()} ${pullRequest.getTitle()}`,
            });

            if (mergeResult.merged) {
                this.#log(`Merged #${pullRequest.getNumber()} into ${branch}`);

                mergedPullRequests.push(pullRequest);
            } else if (mergeResult.conflicts) {
                this.#log(`Merge conflict on #${pullRequest.getNumber()}, skipping it`);
            } else {
                this.#log(`Could not merge #${pullRequest.getNumber()}, skipping it: ${mergeResult.error.message}`);

                failedPullRequests.push(pullRequest);
            }
        }

        if (mergedPullRequests.length < this.#minimumPullRequests) {
            await this.#github.deleteBranch(branch);
        }

        return {
            branch,
            mergedPullRequests,
            failedPullRequests,
        };
    }

    /**
     * Opens the PR of the train, listing the numbers of the boarded PRs in its body.
     *
     * @param {object} options
     * @param {string} options.branch Branch of the train.
     * @param {PullRequest[]} options.pullRequests PRs on the train.
     * @returns {Promise<PullRequest>}
     */
    async #openTrainPullRequest({
        branch,
        pullRequests,
    }) {
        const pullRequestList = pullRequests
            .map(pullRequest => `- #${pullRequest.getNumber()}`)
            .join('\n');

        const pullRequestBody = this.#pullRequestHeader === null
            ? pullRequestList
            : `${this.#pullRequestHeader}\n\n${pullRequestList}`;

        return this.#github.openPullRequest({
            head: branch,
            baseBranch: this.#baseBranch,
            pullRequestTitle: this.#pullRequestTitle,
            pullRequestBody,
        });
    }
}
