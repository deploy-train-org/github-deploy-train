/**
 * A commit and the SHAs of its parents.
 */
export default class Commit {
    /**
     * Commit SHA.
     *
     * @type {string}
     */
    #sha;

    /**
     * SHAs of the parents, the first parent first.
     *
     * @type {string[]}
     */
    #parentShas;

    /**
     * Validates the fields and stores them.
     *
     * @param {object} fields
     * @param {string} fields.sha Commit SHA.
     * @param {string[]} fields.parentShas SHAs of the parents, the first parent first.
     * @throws {TypeError} When the SHA is blank or the parent SHAs are not an array.
     */
    constructor({
        sha,
        parentShas,
    }) {
        if (!sha) {
            throw new TypeError('SHA cannot be blank');
        }

        if (!Array.isArray(parentShas)) {
            throw new TypeError('Parent SHAs must be an array');
        }

        this.#sha = sha;
        this.#parentShas = [...parentShas];
    }

    /**
     * Returns the commit SHA.
     *
     * @returns {string}
     */
    getSha() {
        return this.#sha;
    }

    /**
     * Returns the SHAs of every parent.
     *
     * @returns {string[]}
     */
    getParentShas() {
        return [...this.#parentShas];
    }

    /**
     * Returns the SHA of the first parent, the branch that received the merge.
     *
     * @returns {string | undefined} Undefined when the commit has no parents.
     */
    getFirstParentSha() {
        return this.#parentShas[0];
    }

    /**
     * Returns the SHAs of the parents after the first, the commits that were merged in.
     *
     * @returns {string[]}
     */
    getMergedParentShas() {
        return this.#parentShas.slice(1);
    }

    /**
     * Tells whether the commit merged in at least one other commit.
     *
     * @returns {boolean}
     */
    isMerge() {
        return this.#parentShas.length > 1;
    }
}
