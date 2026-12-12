export default class PullRequest {
    #nodeId;
    #number;
    #title;
    #url;
    #sha;
    #branch;
    #mergeable;
    #hasAutoMerge;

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

    getNodeId() {
        return this.#nodeId;
    }

    getNumber() {
        return this.#number;
    }

    getTitle() {
        return this.#title;
    }

    getUrl() {
        return this.#url;
    }

    getSha() {
        return this.#sha;
    }

    getBranch() {
        return this.#branch;
    }

    getMergeable() {
        return this.#mergeable;
    }

    getHasAutoMerge() {
        return this.#hasAutoMerge;
    }
}
