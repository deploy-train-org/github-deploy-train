import BoardDeployTrain from '../../board-deploy-train.mjs';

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
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * Stores the options.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {(message: string) => void} options.log Logs a message.
     */
    constructor({
        github,
        log,
    }) {
        this.#github = github;
        this.#log = log;
    }

    /**
     * Removes every deploy train label from a PR.
     *
     * @param {number} pullRequestNumber Pull request number.
     * @returns {Promise<void>}
     */
    async clearLabels(pullRequestNumber) {
        for (const label of [BoardDeployTrain.readyLabel, BoardDeployTrain.boardedLabel]) {
            await this.#github.removeLabelFromPullRequest({
                number: pullRequestNumber,
                label,
            });
        }

        this.#log(`Cleared the deploy train labels of #${pullRequestNumber}`);
    }
}
