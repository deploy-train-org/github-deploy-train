/**
 * A commit linked to its parents.
 */
export default class Commit {
    /**
     * Commit SHA.
     *
     * @type {string}
     */
    #sha;

    /**
     * The parents, the first parent first.
     * The first parent is the commit that received the merge and the others are the commits that were merged in.
     *
     * @type {Commit[]}
     */
    #parents;

    /**
     * Validates the fields and stores them.
     *
     * @param {object} fields
     * @param {string} fields.sha Commit SHA.
     * @param {Commit[]} [fields.parents] The parents, the first parent first.
     * @throws {TypeError} When the SHA is blank or the parents are not commits.
     */
    constructor({
        sha,
        parents = [],
    }) {
        if (!sha) {
            throw new TypeError('SHA cannot be blank');
        }

        if (!Array.isArray(parents) || !parents.every(parent => parent instanceof Commit)) {
            throw new TypeError('Parents must be commits');
        }

        this.#sha = sha;
        this.#parents = [...parents];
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
     * Lists the SHAs merged in along the first parents that end at this commit.
     * Every parent after the first counts, so an octopus merge yields several.
     * The line ends at a commit without parents, which is the target branch.
     *
     * @returns {string[]} Merged SHAs, oldest merge first.
     * @throws {Error} When a commit on the line is not a merge commit.
     */
    listMergedShas() {
        const [firstParent, ...mergedParents] = this.#parents;

        if (!firstParent) {
            return [];
        }

        if (mergedParents.length === 0) {
            throw new Error(`Commit ${this.#sha} is not a merge commit`);
        }

        return [
            ...firstParent.listMergedShas(),
            ...mergedParents.map(mergedParent => mergedParent.getSha()),
        ];
    }
}
