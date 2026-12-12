/**
 * Name of the branch that carries a deploy train.
 */
export default class DeployTrainBranch {
    /**
     * Target branch of the train.
     * @type {string}
     */
    #targetBranch;
    
    /**
     * Sorted numbers of the PRs on the train.
     * @type {number[]}
     */
    #pullRequestNumbers;

    /**
     * Validates the target branch and the pull request numbers.
     *
     * @param {object} fields
     * @param {string} fields.targetBranch Target branch of the train.
     * @param {number[]} fields.pullRequestNumbers Numbers of the PRs on the train.
     * @throws {TypeError} When the target branch is blank or the numbers are empty or not positive integers.
     */
    constructor({
        targetBranch,
        pullRequestNumbers,
    }) {
        if (!targetBranch) {
            throw new TypeError('Target branch cannot be blank');
        }

        if (!Array.isArray(pullRequestNumbers) || pullRequestNumbers.length === 0) {
            throw new TypeError('Pull request numbers cannot be empty');
        }

        if (!pullRequestNumbers.every(number => Number.isInteger(number) && number > 0)) {
            throw new TypeError('Pull request numbers must be positive integers');
        }

        this.#targetBranch = targetBranch;
        this.#pullRequestNumbers = [...pullRequestNumbers].sort((first, second) => first - second);
    }

    /**
     * Returns the branch name.
     * @returns {string}
     */
    getName() {
        return `deploy-train-to-${this.#targetBranch}/prs-${this.#pullRequestNumbers.join('-')}`;
    }
}
