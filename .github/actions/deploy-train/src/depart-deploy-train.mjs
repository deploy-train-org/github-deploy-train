import BoardDeployTrain from './board-deploy-train.mjs';
import sleep from './sleep.mjs';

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
     * Base branch of the PRs.
     *
     * @type {string}
     */
    #baseBranch;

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
     * Title of the train PR.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Milliseconds between polls for eligible PRs.
     *
     * @type {number}
     */
    #pollIntervalMilliseconds = 30 * 1000;

    /**
     * How many times to look at a PR whose mergeability GitHub has not computed yet before giving up.
     *
     * @type {number}
     */
    #mergeabilityMaxAttempts = 6;

    /**
     * Milliseconds between the looks at a PR whose mergeability is not computed yet.
     *
     * @type {number}
     */
    #mergeabilityIntervalMilliseconds = 5 * 1000;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.label Label that marks a PR as ready.
     * @param {string} options.baseBranch Base branch of the PRs.
     * @param {string} options.pullRequestTitle Title of the train PR.
     * @param {number} options.maxPullRequests Maximum number of PRs on the train.
     * @param {number} options.maxWaitMinutes Maximum minutes to wait for more PRs.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When an option is blank or out of range.
     */
    constructor({
        github,
        label,
        baseBranch,
        pullRequestTitle,
        maxPullRequests,
        maxWaitMinutes,
        log,
    }) {
        if (!label) {
            throw new TypeError('Label cannot be blank');
        }

        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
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
        this.#baseBranch = baseBranch;
        this.#maxPullRequests = maxPullRequests;
        this.#maxWaitMinutes = maxWaitMinutes;
        this.#pullRequestTitle = pullRequestTitle;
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
        } = await this.#waitForPullRequests(Date.now());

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

        const boardDeployTrain = this.#createBoardDeployTrain();

        const {
            branch,
            pullRequestUrl,
        } = await boardDeployTrain.board(pullRequests);

        return {
            pullRequests,
            branch,
            pullRequestUrl,
        };
    }

    /**
     * Polls for eligible PRs until the maximum or the wait limit.
     *
     * @param {number} startedAt Timestamp of the first poll in milliseconds.
     * @returns {Promise<{ pullRequests: PullRequest[], reason: string }>}
     */
    async #waitForPullRequests(startedAt) {
        const pullRequests = await this.#listEligiblePullRequests();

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

        return this.#waitForPullRequests(startedAt);
    }

    /**
     * Lists the PRs that can board, up to the maximum.
     * They have the ready label, are not on a train yet, wait for no review, have no requested changes and are not queued.
     * A PR whose mergeability GitHub has not computed yet is fetched again, so that a PR labeled right after it was opened is not left behind.
     *
     * @returns {Promise<PullRequest[]>}
     */
    async #listEligiblePullRequests() {
        const pullRequests = await this.#github.searchPullRequests({
            baseBranch: this.#baseBranch,
            label: this.#label,
            excludedLabel: BoardDeployTrain.boardedLabel,
            reviewRequired: false,
            changesRequested: false,
            queued: false,
        });

        const resolvedPullRequests = await Promise.all(pullRequests.map(pullRequest => this.#fetchWithKnownMergeability({
            pullRequest,
            attemptsLeft: this.#mergeabilityMaxAttempts,
        })));

        return resolvedPullRequests
            .filter(pullRequest => pullRequest.isBoardable())
            .slice(0, this.#maxPullRequests);
    }

    /**
     * Fetches a PR again until GitHub has computed whether it can be merged, or until the attempts end.
     *
     * @param {object} options
     * @param {PullRequest} options.pullRequest PR as last fetched.
     * @param {number} options.attemptsLeft Attempts left.
     * @returns {Promise<PullRequest>}
     */
    async #fetchWithKnownMergeability({
        pullRequest,
        attemptsLeft,
    }) {
        if (pullRequest.isMergeabilityKnown() || attemptsLeft <= 1) {
            return pullRequest;
        }

        await sleep(this.#mergeabilityIntervalMilliseconds);

        const [current] = await this.#github.findPullRequestsByNumbers([pullRequest.getNumber()]);

        return this.#fetchWithKnownMergeability({
            pullRequest: current,
            attemptsLeft: attemptsLeft - 1,
        });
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
     * Creates the boarding of the train PR.
     *
     * @returns {BoardDeployTrain}
     */
    #createBoardDeployTrain() {
        return new BoardDeployTrain({
            github: this.#github,
            baseBranch: this.#baseBranch,
            pullRequestTitle: this.#pullRequestTitle,
            log: this.#log,
        });
    }
}
