import BoardDeployTrain from './board-deploy-train.mjs';

/**
 * Removes the deploy train labels from a PR that is no longer open, so that reopening it does not board it by itself or keep it off the trains.
 */
export default class ClearDeployTrainLabels {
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
     * @param {string} options.label Label that marks a PR as ready.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the label is blank.
     */
    constructor({
        github,
        label,
        log,
    }) {
        if (!label) {
            throw new TypeError('Label cannot be blank');
        }

        this.#github = github;
        this.#label = label;
        this.#log = log;
    }

    /**
     * Removes the ready label and the boarded label from a PR.
     *
     * @param {number} pullRequestNumber Pull request number.
     * @returns {Promise<void>}
     */
    async clear(pullRequestNumber) {
        for (const label of [this.#label, BoardDeployTrain.boardedLabel]) {
            await this.#github.removeLabelFromPullRequest({
                number: pullRequestNumber,
                label,
            });
        }

        this.#log(`Cleared the deploy train labels of #${pullRequestNumber}`);
    }
}
