/**
 * Splits a failed train into two smaller trains, not implemented yet.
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
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When a branch is blank.
     */
    constructor({
        github,
        targetBranch,
        failedTrainBranch,
        log,
    }) {
        if (!targetBranch) {
            throw new TypeError('Target branch cannot be blank');
        }

        if (!failedTrainBranch) {
            throw new TypeError('Failed train branch cannot be blank');
        }

        this.#github = github;
        this.#targetBranch = targetBranch;
        this.#failedTrainBranch = failedTrainBranch;
        this.#log = log;
    }

    /**
     * Splits the failed train, not implemented yet.
     *
     * @returns {Promise<void>}
     */
    async decouple() {
        this.#log('Not implemented yet');
    }
}
