import BoardDeployTrain from '../../board-deploy-train.mjs';

/**
 * Removes the deploy train labels from the PRs that are no longer open, so that reopening one does not board it by itself or keep it off the trains.
 */
export default class ClearDeployTrainLabels {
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
     * @param {string} options.baseBranch Base branch of the PRs.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the base branch is blank.
     */
    constructor({
        github,
        baseBranch,
        log,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        this.#github = github;
        this.#baseBranch = baseBranch;
        this.#log = log;
    }

    /**
     * Removes each deploy train label from the closed PRs that still have it.
     *
     * @returns {Promise<void>}
     */
    async clearLabels() {
        for (const label of [BoardDeployTrain.readyLabel, BoardDeployTrain.boardedLabel]) {
            const numbers = await this.#github.listClosedPullRequestNumbers({
                baseBranch: this.#baseBranch,
                label,
            });

            for (const number of numbers) {
                await this.#github.removeLabelFromPullRequest({
                    number,
                    label,
                });

                this.#log(`Cleared ${label} from #${number}`);
            }
        }
    }
}
