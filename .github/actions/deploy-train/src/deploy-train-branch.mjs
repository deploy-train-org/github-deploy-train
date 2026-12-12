/**
 * Name of the branch that carries a deploy train.
 */
export default class DeployTrainBranch {
    /**
     * Base branch of the train.
     *
     * @type {string}
     */
    #baseBranch;

    /**
     * Moment the branch was named, which makes the name unique among the trains of a base branch.
     *
     * @type {Date}
     */
    #createdAt;

    /**
     * Validates the base branch and takes the current time.
     *
     * @param {string} baseBranch Base branch of the train.
     * @throws {TypeError} When the base branch is blank.
     */
    constructor(baseBranch) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        this.#baseBranch = baseBranch;
        this.#createdAt = new Date();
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
        return branch.startsWith(`deploy-train-to-${baseBranch}/`);
    }

    /**
     * Returns the branch name, as the base branch followed by the creation time.
     *
     * @returns {string}
     */
    getName() {
        const timestamp = this.#createdAt.toISOString().replace(/[:.]/g, '-');

        return `deploy-train-to-${this.#baseBranch}/${timestamp}`;
    }
}
