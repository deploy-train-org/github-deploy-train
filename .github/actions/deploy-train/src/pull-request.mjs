function assertNonEmptyString(name, value) {
    if (typeof value !== 'string' || value.length === 0) {
        throw new TypeError(`PullRequest ${name} must be a non empty string, received ${String(value)}`);
    }
}

export default class PullRequest {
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
        assertNonEmptyString('nodeId', nodeId);
        assertNonEmptyString('title', title);
        assertNonEmptyString('url', url);
        assertNonEmptyString('sha', sha);
        assertNonEmptyString('branch', branch);

        if (!Number.isInteger(number) || number <= 0) {
            throw new TypeError(`PullRequest number must be a positive integer, received ${String(number)}`);
        }

        if (mergeable !== true && mergeable !== false && mergeable !== null) {
            throw new TypeError(`PullRequest mergeable must be true, false or null, received ${String(mergeable)}`);
        }

        if (typeof hasAutoMerge !== 'boolean') {
            throw new TypeError(`PullRequest hasAutoMerge must be a boolean, received ${String(hasAutoMerge)}`);
        }

        this.nodeId = nodeId;
        this.number = number;
        this.title = title;
        this.url = url;
        this.sha = sha;
        this.branch = branch;
        this.mergeable = mergeable;
        this.hasAutoMerge = hasAutoMerge;
    }
}
