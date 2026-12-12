import BoardDeployTrain from './board-deploy-train.mjs';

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
     * Target branch of the train.
     *
     * @type {string}
     */
    #targetBranch;

    /**
     * Branch of the failed train.
     *
     * @type {string}
     */
    #failedTrainBranch;

    /**
     * Number of trains the failed train is split into.
     *
     * @type {number}
     */
    #factor;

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
     * @param {string} options.targetBranch Target branch of the train.
     * @param {string} options.failedTrainBranch Branch of the failed train.
     * @param {number} options.factor Number of trains to split into.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When a branch is blank or the factor is not an integer above one.
     */
    constructor({
        github,
        targetBranch,
        failedTrainBranch,
        factor,
        log,
    }) {
        if (!targetBranch) {
            throw new TypeError('Target branch cannot be blank');
        }

        if (!failedTrainBranch) {
            throw new TypeError('Failed train branch cannot be blank');
        }

        if (!Number.isInteger(factor) || factor < 2) {
            throw new TypeError('Factor must be an integer of at least 2');
        }

        this.#github = github;
        this.#targetBranch = targetBranch;
        this.#failedTrainBranch = failedTrainBranch;
        this.#factor = factor;
        this.#log = log;
    }

    /**
     * Finds the PRs merged into the failed train, closes it and boards them on smaller trains.
     *
     * @returns {Promise<void>}
     * @throws {Error} When no merged PR or no open train PR is found.
     */
    async decouple() {
        const pullRequests = await this.#github.listMergedPullRequests({
            targetBranch: this.#targetBranch,
            branch: this.#failedTrainBranch,
        });

        if (pullRequests.length === 0) {
            throw new Error(`No merged pull requests found on ${this.#failedTrainBranch}`);
        }

        const pullRequestTitle = await this.#github.closeTrain({
            branch: this.#failedTrainBranch,
            comment: 'Validation failed, this deploy train was split into smaller trains.',
        });

        if (pullRequestTitle === null) {
            throw new Error(`No open pull request found for ${this.#failedTrainBranch}`);
        }

        const groups = this.#split(pullRequests);

        this.#log(`Decoupling ${this.#failedTrainBranch} into ${groups.length} trains`);

        const boardDeployTrain = new BoardDeployTrain({
            github: this.#github,
            targetBranch: this.#targetBranch,
            pullRequestTitle,
            log: this.#log,
        });

        for (const group of groups) {
            await boardDeployTrain.board(group);
        }
    }

    /**
     * Splits PRs into the factor number of groups, as even as possible and in order.
     * Never creates more groups than PRs.
     *
     * @param {PullRequest[]} pullRequests PRs to split.
     * @returns {PullRequest[][]}
     */
    #split(pullRequests) {
        const groupCount = Math.min(this.#factor, pullRequests.length);
        const minimumSize = Math.floor(pullRequests.length / groupCount);
        const largerGroupCount = pullRequests.length % groupCount;
        const groups = [];

        let start = 0;

        for (let index = 0; index < groupCount; index++) {
            const size = index < largerGroupCount ? minimumSize + 1 : minimumSize;

            groups.push(pullRequests.slice(start, start + size));

            start += size;
        }

        return groups;
    }
}
