import DeployTrainBranch from './deploy-train-branch.mjs';

/**
 * Boards PRs on a deploy train, enabling auto merge on them.
 */
export default class BoardDeployTrain {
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
     * A PR that conflicts with the others is skipped, and the rest board without it.
     * A train that conflicts with the base branch right after it opens is built again, up to a limit.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {Promise<{ branch?: string, pullRequestUrl?: string }>} Empty when no PR is left to board.
     */
    async board(pullRequests) {
        if (pullRequests.length < 2) {
            return this.#boardWithoutTrain(pullRequests);
        }

        for (let attemptNumber = 1; attemptNumber <= this.#maxAttempts; attemptNumber++) {
            const { branch, mergedPullRequests } = await this.#createTrainBranch(pullRequests);

            if (mergedPullRequests.length < 2) {
                await this.#github.deleteBranch(branch);

                return this.#boardWithoutTrain(mergedPullRequests);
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
            };
        }

        this.#log(`Giving up, the train conflicted with ${this.#baseBranch} ${this.#maxAttempts} times`);

        return {};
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
     * Boards the PRs that are left when there are too few for a train.
     * Enables auto merge directly on a single PR and boards nothing when there is none.
     *
     * @param {PullRequest[]} pullRequests Zero or one PR.
     * @returns {Promise<{ pullRequestUrl?: string }>} Empty when no PR is left to board.
     */
    async #boardWithoutTrain(pullRequests) {
        if (pullRequests.length === 0) {
            this.#log('No PR left to board');

            return {};
        }

        const [pullRequest] = pullRequests;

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
     * Creates the branch of the train with every PR merged into it.
     *
     * @param {PullRequest[]} pullRequests PRs to merge.
     * @returns {Promise<{ branch: string, mergedPullRequests: PullRequest[] }>} The branch name and the PRs that merged into it.
     * The PRs that conflict are logged and left out.
     */
    async #createTrainBranch(pullRequests) {
        const deployTrainBranch = new DeployTrainBranch(this.#baseBranch);

        const branch = deployTrainBranch.getName();

        const { mergedPullRequests, conflictingPullRequests } = await this.#github.createMergedBranch({
            baseBranch: this.#baseBranch,
            branch,
            pullRequests,
        });

        for (const conflictingPullRequest of conflictingPullRequests) {
            this.#log(`Merge conflict on #${conflictingPullRequest.getNumber()}, skipping it`);
        }

        return {
            branch,
            mergedPullRequests,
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
