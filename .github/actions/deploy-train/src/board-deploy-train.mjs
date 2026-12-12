/**
 * Boards PRs on a deploy train, enabling auto merge on them.
 */
export default class BoardDeployTrain {
    /**
     * GitHub API client.
     *
     * @type {GitHub}
     */
    #github;

    /**
     * Target branch of the PRs.
     *
     * @type {string}
     */
    #targetBranch;

    /**
     * Title of the train PR.
     *
     * @type {string}
     */
    #pullRequestTitle;

    /**
     * Logs a message.
     *
     * @type {(message: string) => void}
     */
    #log;

    /**
     * Validates the options and stores them.
     *
     * @param {object} options
     * @param {GitHub} options.github GitHub API client.
     * @param {string} options.targetBranch Target branch of the PRs.
     * @param {string} options.pullRequestTitle Title of the train PR.
     * @param {(message: string) => void} options.log Logs a message.
     * @throws {TypeError} When the target branch or the title is blank.
     */
    constructor({
        github,
        targetBranch,
        pullRequestTitle,
        log,
    }) {
        if (!targetBranch) {
            throw new TypeError('Target branch cannot be blank');
        }

        if (!pullRequestTitle) {
            throw new TypeError('Pull request title cannot be blank');
        }

        this.#github = github;
        this.#targetBranch = targetBranch;
        this.#pullRequestTitle = pullRequestTitle;
        this.#log = log;
    }

    /**
     * Enables auto merge directly on a single PR or opens a train PR for several.
     *
     * @param {PullRequest[]} pullRequests PRs to board.
     * @returns {Promise<{ branch?: string, pullRequestUrl: string }>}
     */
    async board(pullRequests) {
        if (pullRequests.length === 1) {
            const [pullRequest] = pullRequests;

            await this.#github.enableAutoMergePullRequest(pullRequest.getNodeId());

            this.#log(`No train needed for #${pullRequest.getNumber()}`);

            return {
                pullRequestUrl: pullRequest.getUrl(),
            };
        }

        const branch = await this.#github.createMergedBranch({
            targetBranch: this.#targetBranch,
            pullRequests,
        });

        this.#log(`Branch ${branch} created with ${pullRequests.length} PRs`);

        const pullRequestBody = pullRequests
            .map(pullRequest => `- #${pullRequest.getNumber()} ${pullRequest.getTitle()}`)
            .join('\n');

        const openedPullRequest = await this.#github.openPullRequest({
            head: branch,
            targetBranch: this.#targetBranch,
            pullRequestTitle: this.#pullRequestTitle,
            pullRequestBody,
        });

        await this.#github.enableAutoMergePullRequest(openedPullRequest.getNodeId());

        this.#log(`PR opened: ${openedPullRequest.getUrl()}`);

        return {
            branch,
            pullRequestUrl: openedPullRequest.getUrl(),
        };
    }
}
