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
     * @param {string} options.pullRequestTitle Start of the title of the train PR, which gets the number of PRs as a suffix such as - 3 PR(s).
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
     * A single PR boards alone without a train branch.
     * A PR that conflicts with the others, or that could not be merged, is logged and left out, and the rest board without it.
     * The branch is deleted when fewer PRs than the minimum merged, since there is no train to carry them.
     * A train that conflicts with the base branch right after it opens is built again, up to a limit.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {Promise<void>}
     */
    async board(pullRequests) {
        if (pullRequests.length === 0) {
            this.#log('No PR to board');

            return;
        }

        if (pullRequests.length === 1) {
            const [singlePullRequest] = pullRequests;

            this.#log(`Boarding #${singlePullRequest.getNumber()} alone`);

            await this.#github.enableAutoMergePullRequest(singlePullRequest.getNodeId());

            await this.#github.commentOnPullRequest({
                number: singlePullRequest.getNumber(),
                comment: 'This PR boarded alone, so no deploy train was opened for it.',
            });

            return;
        }

        for (let attemptNumber = 1; attemptNumber <= this.#maxAttempts; attemptNumber++) {
            const deployTrainBranch = this.#createBranchName(pullRequests);

            const baseSha = await this.#github.getBranchSha(this.#baseBranch);

            await this.#github.createBranch({
                branch: deployTrainBranch,
                sha: baseSha,
            });

            this.#log(`Building ${deployTrainBranch}`);

            const mergedPullRequests = [];

            for (const pullRequest of pullRequests) {
                const mergeResult = await this.#github.mergeCommitIntoBranch({
                    branch: deployTrainBranch,
                    sha: pullRequest.getSha(),
                    message: `Merge #${pullRequest.getNumber()} ${pullRequest.getTitle()}`,
                });

                if (mergeResult.merged) {
                    this.#log(`Merged #${pullRequest.getNumber()} into ${deployTrainBranch}`);

                    mergedPullRequests.push(pullRequest);
                } else if (mergeResult.conflicts) {
                    this.#log(`Merge conflict on #${pullRequest.getNumber()}, skipping it`);
                } else {
                    this.#log(`Could not merge #${pullRequest.getNumber()}, skipping it: ${mergeResult.error.message}`);
                }
            }

            if (mergedPullRequests.length < this.#minimumPullRequests) {
                await this.#github.deleteBranch(deployTrainBranch);

                if (mergedPullRequests.length === 0) {
                    this.#log('No PR left to board');

                    return;
                }

                const [remainingPullRequest] = mergedPullRequests;

                this.#log(`Boarding #${remainingPullRequest.getNumber()} alone`);

                await this.#github.enableAutoMergePullRequest(remainingPullRequest.getNodeId());

                await this.#github.commentOnPullRequest({
                    number: remainingPullRequest.getNumber(),
                    comment: 'This PR boarded alone, so no deploy train was opened for it.',
                });

                return;
            }

            this.#log(`Branch ${deployTrainBranch} created with ${mergedPullRequests.length} PRs`);

            const openedPullRequest = await this.#openTrainPullRequest({
                branch: deployTrainBranch,
                pullRequests: mergedPullRequests,
            });

            if (openedPullRequest.hasConflict()) {
                await this.#recallConflictingTrain(deployTrainBranch);

                continue;
            }

            await this.#github.enableAutoMergePullRequest(openedPullRequest.getNodeId());

            await this.#labelBoardedPullRequests(mergedPullRequests);

            this.#log(`PR opened: ${openedPullRequest.getUrl()}`);

            return;
        }

        this.#log(`Giving up, the train conflicted with ${this.#baseBranch} ${this.#maxAttempts} times`);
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
     * Names a train branch after the base branch and the numbers of the PRs to board.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {string}
     */
    #createBranchName(pullRequests) {
        const numbers = pullRequests
            .map(pullRequest => pullRequest.getNumber())
            .join('-');

        return `${BoardDeployTrain.#branchPrefix}${this.#baseBranch}/prs-${numbers}`;
    }

    /**
     * Opens the PR of the train, counting the boarded PRs in its title and listing their numbers in its body.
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

        const pullRequestTitle = `${this.#pullRequestTitle} - ${pullRequests.length} PR(s)`;

        if (this.#pullRequestHeader === null) {
            return this.#github.openPullRequest({
                head: branch,
                baseBranch: this.#baseBranch,
                pullRequestTitle: pullRequestTitle,
                pullRequestBody: pullRequestList,
            });
        }

        return this.#github.openPullRequest({
            head: branch,
            baseBranch: this.#baseBranch,
            pullRequestTitle,
            pullRequestBody: `${this.#pullRequestHeader}\n\n${pullRequestList}`,
        });
    }
}
