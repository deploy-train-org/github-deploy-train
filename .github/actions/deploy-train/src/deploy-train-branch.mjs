/**
 * Name of the branch that carries a deploy train.
 */
export default class DeployTrainBranch {
    /**
     * Base branch of the train.
     * @type {string}
     */
    #baseBranch;
    
    /**
     * Sorted numbers of the PRs on the train.
     * @type {number[]}
     */
    #pullRequestNumbers;

    /**
     * Validates the base branch and the pull request numbers.
     *
     * @param {object} fields
     * @param {string} fields.baseBranch Base branch of the train.
     * @param {number[]} fields.pullRequestNumbers Numbers of the PRs on the train.
     * @throws {TypeError} When the base branch is blank or the numbers are empty or not positive integers.
     */
    constructor({
        baseBranch,
        pullRequestNumbers,
    }) {
        if (!baseBranch) {
            throw new TypeError('Base branch cannot be blank');
        }

        if (!Array.isArray(pullRequestNumbers) || pullRequestNumbers.length === 0) {
            throw new TypeError('Pull request numbers cannot be empty');
        }

        if (!pullRequestNumbers.every(number => Number.isInteger(number) && number > 0)) {
            throw new TypeError('Pull request numbers must be positive integers');
        }

        this.#baseBranch = baseBranch;
        this.#pullRequestNumbers = [...pullRequestNumbers].sort((first, second) => first - second);
    }

    /**
     * Returns the branch name.
     * @returns {string}
     */
    getName() {
        return `deploy-train-to-${this.#baseBranch}/prs-${this.#pullRequestNumbers.join('-')}`;
    }
}
