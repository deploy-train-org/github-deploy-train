import BoardDeployTrain from '../../board-deploy-train.mjs';

/**
 * Splits a failed train into smaller trains.
 */
export default class DecoupleDeployTrain {
    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Base branch of the train.
     *
     * @type {string}
     */
    #baseBranch;

    /**
     * Branch of the failed train, or null to look for the trains whose checks failed.
     *
     * @type {string | null}
     */
    #failedTrainBranch;

    /**
     * Title of the PRs opened for the new trains, followed by the position of the train among the new ones.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Number of trains the failed train is split into.
     *
     * @type {number}
     */
    #decoupleFactor;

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
     * @param {string} options.baseBranch Base branch of the train.
     * @param {string | null} options.failedTrainBranch Branch of the failed train, or null to look for the trains whose checks failed.
     * @param {string} options.pullRequestTitle Title of the PRs opened for the new trains, which get the position of the train as a suffix such as - 1 of 2.
     * @param {number} options.decoupleFactor Number of trains to split into.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When a branch or the title is blank, the failed train branch being null aside, or the decouple factor is not an integer above one.
     */
    constructor({
        github,
        baseBranch,
        failedTrainBranch,
        pullRequestTitle,
        decoupleFactor,
        log,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        if (failedTrainBranch === '') {
            throw new TypeError('Failed train branch cannot be blank');
        }

        if (!pullRequestTitle) {
            throw new TypeError('Pull request title cannot be blank');
        }

        if (!Number.isInteger(decoupleFactor) || decoupleFactor < 2) {
            throw new TypeError('Decouple factor must be an integer of at least 2');
        }

        this.#github = github;
        this.#baseBranch = baseBranch;
        this.#failedTrainBranch = failedTrainBranch;
        this.#pullRequestTitle = pullRequestTitle;
        this.#decoupleFactor = decoupleFactor;
        this.#log = log;
    }

    /**
     * Splits the failed train, or every open train of the base branch whose checks failed when no train is given.
     *
     * @returns {Promise<void>}
     * @throws {Error} When no merged PR is found on a train.
     */
    async decouple() {
        if (this.#failedTrainBranch !== null) {
            await this.#decoupleTrain(this.#failedTrainBranch);

            return;
        }

        const failedTrainBranches = await this.#listFailedTrainBranches();

        if (failedTrainBranches.length === 0) {
            this.#log(`No open deploy train to ${this.#baseBranch} has failed checks, nothing to decouple`);

            return;
        }

        for (const failedTrainBranch of failedTrainBranches) {
            await this.#decoupleTrain(failedTrainBranch);
        }
    }

    /**
     * Lists the branches of the open trains of the base branch whose checks failed.
     *
     * @returns {Promise<string[]>}
     */
    async #listFailedTrainBranches() {
        const pullRequests = await this.#github.listOpenPullRequests(this.#baseBranch);

        const failedTrainBranches = [];

        for (const pullRequest of pullRequests) {
            const isTrain = BoardDeployTrain.isTrainBranch({
                branch: pullRequest.getBranch(),
                baseBranch: this.#baseBranch,
            });

            if (isTrain && await this.#github.hasFailedCheck(pullRequest.getSha())) {
                failedTrainBranches.push(pullRequest.getBranch());
            }
        }

        return failedTrainBranches;
    }

    /**
     * Finds the PRs merged into a failed train, closes it and boards them on smaller trains.
     *
     * @param {string} failedTrainBranch Branch of the failed train.
     * @returns {Promise<void>}
     * @throws {Error} When no merged PR is found.
     */
    async #decoupleTrain(failedTrainBranch) {
        const pullRequests = await this.#listMergedPullRequests(failedTrainBranch);

        const closedNumbers = await this.#closeFailedTrainPullRequests(failedTrainBranch);

        await this.#deleteFailedTrainBranch(failedTrainBranch);

        await BoardDeployTrain.unboard({
            github: this.#github,
            pullRequests,
        });

        await this.#boardGroups({
            failedTrainBranch,
            pullRequests,
            closedNumbers,
        });
    }

    /**
     * Lists the PRs merged into the failed train, in merge order.
     *
     * @param {string} failedTrainBranch Branch of the failed train.
     * @returns {Promise<PullRequest[]>} At least one PR.
     * @throws {Error} When no merged PR is found.
     */
    async #listMergedPullRequests(failedTrainBranch) {
        const pullRequests = await this.#github.listMergedPullRequests({
            baseBranch: this.#baseBranch,
            headBranch: failedTrainBranch,
        });

        if (pullRequests.length === 0) {
            throw new Error(`No merged pull requests found on ${failedTrainBranch}`);
        }

        return pullRequests;
    }

    /**
     * Comments on and closes the open PRs of the failed train.
     *
     * @param {string} failedTrainBranch Branch of the failed train.
     * @returns {Promise<number[]>} Numbers of the PRs that were closed.
     */
    async #closeFailedTrainPullRequests(failedTrainBranch) {
        return this.#github.closeOpenPullRequests({
            branch: failedTrainBranch,
            comment: 'Validation failed, this deploy train was split into smaller trains.',
        });
    }

    /**
     * Deletes the branch of the failed train.
     *
     * @param {string} failedTrainBranch Branch of the failed train.
     * @returns {Promise<void>}
     */
    async #deleteFailedTrainBranch(failedTrainBranch) {
        await this.#github.deleteBranch(failedTrainBranch);
    }

    /**
     * Splits the PRs into groups and boards each group on its own train, whose body points to the failed train.
     *
     * @param {object} options
     * @param {string} options.failedTrainBranch Branch of the failed train.
     * @param {PullRequest[]} options.pullRequests PRs to split and board.
     * @param {number[]} options.closedNumbers Numbers of the PRs of the failed train.
     * @returns {Promise<void>}
     */
    async #boardGroups({
        failedTrainBranch,
        pullRequests,
        closedNumbers,
    }) {
        this.#log(`Decoupling ${failedTrainBranch}`);

        const pullRequestHeader = closedNumbers.length === 0
            ? null
            : `Decoupled from ${closedNumbers.map(number => `#${number}`).join(', ')}`;

        const groups = [...this.#splitPullRequests(pullRequests)];

        for (const [index, group] of groups.entries()) {
            const boardDeployTrain = new BoardDeployTrain({
                github: this.#github,
                baseBranch: this.#baseBranch,
                pullRequestTitle: `${this.#pullRequestTitle} - ${index + 1} of ${groups.length}`,
                pullRequestHeader,
                log: this.#log,
            });

            await boardDeployTrain.board(group);
        }
    }

    /**
     * Splits PRs into the decouple factor number of groups, in order and with sizes that differ by at most one.
     * Never creates more groups than PRs.
     * Each group starts at its proportional position in the list, rounded to the nearest PR.
     *
     * @param {PullRequest[]} pullRequests PRs to split.
     * @yields {PullRequest[]} One group of PRs.
     */
    *#splitPullRequests(pullRequests) {
        const groupCount = Math.min(this.#decoupleFactor, pullRequests.length);
        const pullRequestsPerGroup = pullRequests.length / groupCount;

        for (let groupIndex = 0; groupIndex < groupCount; groupIndex++) {
            const start = Math.round(groupIndex * pullRequestsPerGroup);
            const end = Math.round((groupIndex + 1) * pullRequestsPerGroup);

            yield pullRequests.slice(start, end);
        }
    }
}
