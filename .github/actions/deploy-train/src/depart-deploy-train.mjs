/**
 * Resolves after the given milliseconds.
 *
 * @param {number} milliseconds Time to wait.
 * @returns {Promise<void>}
 */
function sleep(milliseconds) {
    return new Promise(resolve => setTimeout(resolve, milliseconds));
}

/**
 * Boards the eligible PRs on a train and departs.
 */
export default class DepartDeployTrain {
    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Label that marks a PR as ready.
     *
     * @type {string}
     */
    #label;

    /**
     * Target branch of the PRs.
     *
     * @type {string}
     */
    #targetBranch;

    /**
     * Title of the train PR.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Maximum number of PRs on the train.
     *
     * @type {number}
     */
    #maxPullRequests;

    /**
     * Maximum minutes to wait for more PRs.
     *
     * @type {number}
     */
    #maxWaitMinutes;

    /**
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * Milliseconds between polls for eligible PRs.
     *
     * @type {number}
     */
    #pollIntervalMilliseconds = 30 * 1000;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.label Label that marks a PR as ready.
     * @param {string} options.targetBranch Target branch of the PRs.
     * @param {string} options.pullRequestTitle Title of the train PR.
     * @param {number} options.maxPullRequests Maximum number of PRs on the train.
     * @param {number} options.maxWaitMinutes Maximum minutes to wait for more PRs.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When an option is blank or out of range.
     */
    constructor({
        github,
        label,
        targetBranch,
        pullRequestTitle,
        maxPullRequests,
        maxWaitMinutes,
        log,
    }) {
        if (!label) {
            throw new TypeError('Label cannot be blank');
        }

        if (!targetBranch) {
            throw new TypeError('Target branch cannot be blank');
        }

        if (!pullRequestTitle) {
            throw new TypeError('Pull request title cannot be blank');
        }

        if (!Number.isInteger(maxPullRequests) || maxPullRequests <= 0) {
            throw new TypeError('Max pull requests must be a positive integer');
        }

        if (!Number.isFinite(maxWaitMinutes) || maxWaitMinutes < 0) {
            throw new TypeError('Max wait minutes must be zero or more');
        }

        this.#github = github;
        this.#label = label;
        this.#targetBranch = targetBranch;
        this.#pullRequestTitle = pullRequestTitle;
        this.#maxPullRequests = maxPullRequests;
        this.#maxWaitMinutes = maxWaitMinutes;
        this.#log = log;
    }

    /**
     * Waits for eligible PRs, then boards them and departs.
     *
     * @returns {Promise<{ pullRequests: PullRequest[], branch?: string, pullRequestUrl?: string }>}
     */
    async depart() {
        const {
            pullRequests,
            reason,
        } = await this.#waitForPullRequests({ startedAt: Date.now() });

        for (const pullRequest of pullRequests) {
            this.#log(`#${pullRequest.getNumber()} ${pullRequest.getTitle()} (${pullRequest.getBranch()}) ${pullRequest.getUrl()}`);
        }

        if (pullRequests.length === 0) {
            this.#log('No eligible PRs');

            return {
                pullRequests,
            };
        }

        this.#log(`Departing, ${reason}`);

        const {
            branch,
            pullRequestUrl,
        } = await this.#boardPullRequests({ pullRequests });

        return {
            pullRequests,
            branch,
            pullRequestUrl,
        };
    }

    /**
     * Polls for eligible PRs until the maximum or the wait limit.
     *
     * @param {object} options
     * @param {number} options.startedAt Timestamp of the first poll in milliseconds.
     * @returns {Promise<{ pullRequests: PullRequest[], reason: string }>}
     */
    async #waitForPullRequests({ startedAt }) {
        const pullRequests = await this.#github.listEligiblePullRequests({
            label: this.#label,
            targetBranch: this.#targetBranch,
            maxPullRequests: this.#maxPullRequests,
        });

        if (pullRequests.length === 0) {
            return {
                pullRequests,
                reason: 'no eligible PRs',
            };
        }

        this.#log(`${pullRequests.length} of ${this.#maxPullRequests} PRs`);

        if (pullRequests.length >= this.#maxPullRequests) {
            return {
                pullRequests,
                reason: `max-pull-requests (${this.#maxPullRequests}) reached`,
            };
        }

        if (Date.now() - startedAt >= this.#maxWaitMinutes * 60 * 1000) {
            return {
                pullRequests,
                reason: `max-wait-minutes (${this.#maxWaitMinutes}) elapsed`,
            };
        }

        await this.#waitForNextPoll();

        return this.#waitForPullRequests({ startedAt });
    }

    /**
     * Waits before polling for eligible PRs again.
     *
     * @returns {Promise<void>}
     */
    async #waitForNextPoll() {
        await sleep(this.#pollIntervalMilliseconds);
    }

    /**
     * Enables auto merge directly or opens a train PR.
     *
     * @param {object} options
     * @param {PullRequest[]} options.pullRequests PRs to board.
     * @returns {Promise<{ branch?: string, pullRequestUrl: string }>}
     */
    async #boardPullRequests({ pullRequests }) {
        if (pullRequests.length === 1) {
            const [pullRequest] = pullRequests;

            await this.#github.enableAutoMergePullRequest({
                pullRequestNodeId: pullRequest.getNodeId(),
            });

            this.#log(`No train needed for #${pullRequest.getNumber()}`);

            return {
                pullRequestUrl: pullRequest.getUrl(),
            };
        }

        const branch = await this.#github.createMergedBranch({
            targetBranch: this.#targetBranch,
            pullRequests,
        });

        this.#log(`Branch ${branch} created with ${pullRequests.length} PRs`);

        const pullRequestBody = pullRequests
            .map(pullRequest => `- #${pullRequest.getNumber()} ${pullRequest.getTitle()}`)
            .join('\n');

        const openedPullRequest = await this.#github.openPullRequest({
            head: branch,
            targetBranch: this.#targetBranch,
            pullRequestTitle: this.#pullRequestTitle,
            pullRequestBody,
        });

        await this.#github.enableAutoMergePullRequest({
            pullRequestNodeId: openedPullRequest.getNodeId(),
        });

        this.#log(`PR opened: ${openedPullRequest.getUrl()}`);

        return {
            branch,
            pullRequestUrl: openedPullRequest.getUrl(),
        };
    }
}
