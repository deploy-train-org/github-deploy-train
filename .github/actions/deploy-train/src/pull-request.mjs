/**
 * A pull request with validated, read only fields.
 */
export default class PullRequest {
    /**
     * GraphQL node ID.
     * @type {string}
     */
    #nodeId;
    /**
     * Pull request number.
     * @type {number}
     */
    #number;
    /**
     * Pull request title.
     * @type {string}
     */
    #title;
    /**
     * Pull request web URL.
     * @type {string}
     */
    #url;
    /**
     * Head commit SHA.
     * @type {string}
     */
    #sha;
    /**
     * Head branch name.
     * @type {string}
     */
    #branch;
    /**
     * Whether it can be merged, null while GitHub computes it.
     * @type {boolean | null}
     */
    #mergeable;
    /**
     * Whether auto merge is enabled.
     * @type {boolean}
     */
    #hasAutoMerge;

    /**
     * Validates the fields and stores them.
     *
     * @param {object} fields
     * @param {string} fields.nodeId GraphQL node ID.
     * @param {number} fields.number Pull request number.
     * @param {string} fields.title Pull request title.
     * @param {string} fields.url Pull request web URL.
     * @param {string} fields.sha Head commit SHA.
     * @param {string} fields.branch Head branch name.
     * @param {boolean | null} fields.mergeable Whether it can be merged.
     * @param {boolean} fields.hasAutoMerge Whether auto merge is enabled.
     * @throws {TypeError} When a field is blank or has the wrong type.
     */
    constructor({
        nodeId,
        number,
        title,
        url,
        sha,
        branch,
        mergeable,
        hasAutoMerge,
    }) {
        if (!nodeId) {
            throw new TypeError('Node ID cannot be blank');
        }

        if (!title) {
            throw new TypeError('Title cannot be blank');
        }

        if (!url) {
            throw new TypeError('URL cannot be blank');
        }

        if (!sha) {
            throw new TypeError('SHA cannot be blank');
        }

        if (!branch) {
            throw new TypeError('Branch cannot be blank');
        }

        if (!Number.isInteger(number) || number <= 0) {
            throw new TypeError('Number must be a positive integer');
        }

        if (mergeable !== true && mergeable !== false && mergeable !== null) {
            throw new TypeError('Mergeable must be true, false or null');
        }

        if (typeof hasAutoMerge !== 'boolean') {
            throw new TypeError('Auto merge must be a boolean');
        }

        this.#nodeId = nodeId;
        this.#number = number;
        this.#title = title;
        this.#url = url;
        this.#sha = sha;
        this.#branch = branch;
        this.#mergeable = mergeable;
        this.#hasAutoMerge = hasAutoMerge;
    }

    /**
     * Returns the GraphQL node ID.
     * @returns {string}
     */
    getNodeId() {
        return this.#nodeId;
    }

    /**
     * Returns the pull request number.
     * @returns {number}
     */
    getNumber() {
        return this.#number;
    }

    /**
     * Returns the title.
     * @returns {string}
     */
    getTitle() {
        return this.#title;
    }

    /**
     * Returns the web URL.
     * @returns {string}
     */
    getUrl() {
        return this.#url;
    }

    /**
     * Returns the head commit SHA.
     * @returns {string}
     */
    getSha() {
        return this.#sha;
    }

    /**
     * Returns the head branch name.
     * @returns {string}
     */
    getBranch() {
        return this.#branch;
    }

    /**
     * Returns whether it can be merged, or null when unknown.
     * @returns {boolean | null}
     */
    getMergeable() {
        return this.#mergeable;
    }

    /**
     * Returns whether auto merge is enabled.
     * @returns {boolean}
     */
    getHasAutoMerge() {
        return this.#hasAutoMerge;
    }

    /**
     * Tells whether GitHub already computed whether the PR can be merged.
     *
     * @returns {boolean}
     */
    isMergeabilityKnown() {
        return this.#mergeable !== null;
    }

    /**
     * Tells whether the PR conflicts with its base branch.
     *
     * @returns {boolean}
     */
    hasConflict() {
        return this.#mergeable === false;
    }

    /**
     * Tells whether the PR can board a train, which needs it to be mergeable and to have no auto merge yet.
     *
     * @returns {boolean}
     */
    isBoardable() {
        return this.#mergeable === true && !this.#hasAutoMerge;
    }
}
